import { OPTIONS_DROPPED_NOTICE, geminiGenerationConfig } from "./options";
import { EngineError, MSG } from "./types";
import type { ConnectionResult, EngineAdapter, EngineConfig, GenerateRequest } from "./types";

export const GEMINI_DEFAULTS = {
  baseUrl: "https://generativelanguage.googleapis.com",
  /**
   * 이름이 고정된 가벼운 모델. 2026-12-11 같은 키로 실측: gemini-3.5-flash-lite 0.8초(추론 토큰 없음),
   * 최신 별칭 gemini-flash-latest는 503·429가 반복됐다. 다른 모델은 화면에서 모델 ID로 바꾼다.
   */
  model: "gemini-3.5-flash-lite",
} as const;

type FetchFn = typeof fetch;

function trimUrl(u: string): string {
  return u.trim().replace(/\/+$/, "");
}

/** "models/gemini-x"처럼 앞에 붙은 접두어를 떼고 경로에 넣을 수 있게 인코딩한다. */
function modelPath(model: string): string {
  return encodeURIComponent(model.trim().replace(/^models\//, ""));
}

/** 키는 주소(쿼리)에 넣지 않고 헤더로만 보낸다(주소는 기록·캐시에 남기 쉽다). */
function headers(cfg: EngineConfig, json: boolean): Record<string, string> {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  if (cfg.apiKey) h["x-goog-api-key"] = cfg.apiKey;
  return h;
}

function isAbort(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { name?: string }).name === "AbortError";
}

async function readErrorText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "";
  }
}

// Gemini는 잘못된 키에 400(API_KEY_INVALID)을 돌려준다.
const KEY_INVALID_RE = /API_KEY_INVALID|API key not valid|API_KEY_/i;

/** HTTP 오류를 일반 문구의 EngineError로 바꾼다. 본문은 판정에만 쓰고 노출하지 않는다. */
function toEngineError(status: number, body: string): EngineError {
  if (status === 401 || status === 403 || (status === 400 && KEY_INVALID_RE.test(body))) {
    return new EngineError(MSG.unauthorized, "unauthorized", status);
  }
  if (status === 404) return new EngineError(MSG.modelMissing, "model-missing", 404);
  if (status === 429) return new EngineError(MSG.rateLimited, "error", 429);
  if (status === 503) return new EngineError(MSG.overloaded, "error", 503);
  // 원인을 알 수 있게 상태 코드만 붙인다(응답 본문은 노출하지 않는다).
  return new EngineError(`${MSG.generic} (HTTP ${status})`, "error", status);
}

/** 일시적인 서버 상태(붐빔·한도)라 한 번 기다렸다 다시 보낼 만한 상태 코드. */
const RETRYABLE = new Set([429, 503]);

/** signal로 취소할 수 있는 대기. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
    const t = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Gemini API(generateContent, SSE 스트리밍) 어댑터. 대화 전용이다(임베딩은 브라우저가 한다). */
export class GeminiAdapter implements EngineAdapter {
  readonly kind = "gemini" as const;

  constructor(
    private cfg: EngineConfig,
    private fetchFn: FetchFn = (...a) => fetch(...a),
    /** 503·429 뒤 한 번 다시 보내기 전 기다리는 시간(테스트는 0). */
    private retryDelayMs = 2000,
  ) {}

  async checkConnection(cfg: EngineConfig = this.cfg): Promise<ConnectionResult> {
    if (!cfg.apiKey) return { ok: false, message: MSG.keyRequired, code: "unauthorized" };
    let res: Response;
    try {
      res = await this.fetchFn(`${trimUrl(cfg.baseUrl)}/v1beta/models/${modelPath(cfg.model)}`, {
        headers: headers(cfg, false),
      });
    } catch {
      return { ok: false, message: MSG.unreachableGemini, code: "unreachable" };
    }
    if (!res.ok) {
      const e = toEngineError(res.status, await readErrorText(res));
      return { ok: false, status: res.status, message: e.message, code: e.code };
    }
    let methods: unknown;
    try {
      methods = ((await res.json()) as { supportedGenerationMethods?: unknown }).supportedGenerationMethods;
    } catch {
      return { ok: false, status: res.status, message: MSG.generic, code: "error" };
    }
    // 모델 정보가 생성 방식을 알려 주면, 대화(generateContent)를 못 하는 모델(임베딩 전용 등)을 미리 잡는다.
    if (Array.isArray(methods) && !methods.includes("generateContent")) {
      return { ok: false, status: 200, message: MSG.embedOnly, code: "embed-only-model" };
    }
    return { ok: true, status: 200, message: "연결되었어요.", code: "ok" };
  }

  async generate(req: GenerateRequest, onToken: (t: string) => void): Promise<void> {
    const base: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: req.prompt }] }],
    };
    if (req.system) base.systemInstruction = { parts: [{ text: req.system }] };
    const gen = geminiGenerationConfig(this.cfg);
    const hasOptions = Object.keys(gen).length > 0;

    const url = `${trimUrl(this.cfg.baseUrl)}/v1beta/models/${modelPath(this.cfg.model)}:streamGenerateContent?alt=sse`;
    const post = (withOptions: boolean): Promise<Response> =>
      this.fetchFn(url, {
        method: "POST",
        headers: headers(this.cfg, true),
        body: JSON.stringify(withOptions && hasOptions ? { ...base, generationConfig: gen } : base),
        signal: req.signal,
      });

    let res: Response;
    let withOptions = true;
    try {
      res = await post(withOptions);
      // 모델이 옵션(예: 추론 끄기)을 받지 않아 400이면 옵션 없이 한 번만 다시 보낸다. 키 오류는 다시 보내지 않는다.
      if (res.status === 400 && hasOptions) {
        const body = await readErrorText(res);
        if (KEY_INVALID_RE.test(body)) throw toEngineError(400, body);
        withOptions = false;
        res = await post(withOptions);
        if (res.ok) req.onNotice?.(OPTIONS_DROPPED_NOTICE);
      }
      // 서버가 붐비거나(503) 잠깐 한도에 걸리면(429) 잠시 뒤 한 번만 다시 보낸다.
      if (RETRYABLE.has(res.status)) {
        await sleep(this.retryDelayMs, req.signal);
        res = await post(withOptions);
      }
    } catch (e) {
      if (e instanceof EngineError) throw e;
      if (isAbort(e) || req.signal.aborted) return;
      throw new EngineError(MSG.unreachableGemini, "unreachable");
    }
    if (!res.ok) throw toEngineError(res.status, await readErrorText(res));
    if (!res.body) throw new EngineError(MSG.generic, "error");

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buf = "";

    /** SSE 한 줄을 처리한다. 추론 조각(thought)은 화면에 보내지 않는다. */
    const handleLine = (line: string): void => {
      const s = line.trim();
      if (!s.startsWith("data:")) return;
      let obj: {
        candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[];
        error?: unknown;
      };
      try {
        obj = JSON.parse(s.slice(5).trim());
      } catch {
        return; // 깨진 줄은 건너뛴다
      }
      if (obj.error) throw new EngineError(MSG.generic, "error");
      const parts = obj.candidates?.[0]?.content?.parts;
      if (!Array.isArray(parts)) return;
      for (const p of parts) {
        if (p?.thought === true) continue;
        if (typeof p?.text === "string" && p.text.length > 0) onToken(p.text);
      }
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, idx);
          buf = buf.slice(idx + 1);
          handleLine(line);
        }
      }
      buf += decoder.decode();
      handleLine(buf);
    } catch (e) {
      if (isAbort(e) || req.signal.aborted) return;
      if (e instanceof EngineError) throw e;
      throw new EngineError(MSG.generic, "error");
    } finally {
      try {
        await reader.cancel();
      } catch {
        /* 이미 닫힘 */
      }
    }
  }
}

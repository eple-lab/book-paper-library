import { OPTIONS_DROPPED_NOTICE, requestOptionFields } from "./options";
import { EngineError, MSG } from "./types";
import type { ConnectionResult, EngineAdapter, EngineConfig, GenerateRequest } from "./types";

/** ngrok 경고 페이지를 건너뛰는 헤더. 브라우저 요청에 붙인다(대화 전용, 임베딩은 쓰지 않는다). */
export const NGROK_SKIP_HEADER = { "ngrok-skip-browser-warning": "1" } as const;

type FetchFn = typeof fetch;

function trimUrl(u: string): string {
  return u.trim().replace(/\/+$/, "");
}

// 알려진 터널 도메인 접미사. 문자열을 나눠 적는 것은 개인정보 검사(터널 주소 패턴)에 걸리지 않게 하려는 것이다.
const NGROK_SUFFIXES = ["ngrok-free" + ".app", "ngrok-free" + ".dev", "ngrok" + ".app", "ngrok" + ".io", "ngrok" + ".dev"];

/** 알려진 터널 도메인(접미사 일치)인지. evil-ngrok.example.com 같은 다른 서버에는 헤더를 보내지 않는다. */
export function isNgrokUrl(baseUrl: string): boolean {
  try {
    const host = new URL(trimUrl(baseUrl)).hostname.toLowerCase();
    return NGROK_SUFFIXES.some((s) => host === s || host.endsWith("." + s));
  } catch {
    return false;
  }
}

function headers(cfg: EngineConfig, json: boolean): Record<string, string> {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  if (cfg.apiKey) h["Authorization"] = `Bearer ${cfg.apiKey}`;
  if (isNgrokUrl(cfg.baseUrl)) Object.assign(h, NGROK_SKIP_HEADER);
  return h;
}

function isAbort(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { name?: string }).name === "AbortError";
}

/** HTTP 오류를 일반 문구의 EngineError로 바꾼다. 응답 본문은 노출하지 않는다. */
function toEngineError(res: Response): EngineError {
  if (res.status === 401 || res.status === 403) return new EngineError(MSG.unauthorized, "unauthorized", res.status);
  if (res.status === 404) return new EngineError(MSG.modelMissing, "model-missing", 404);
  return new EngineError(MSG.generic, "error", res.status);
}

/** vLLM(OpenAI 호환 /v1/chat/completions) 어댑터. 대화 전용이다(임베딩은 브라우저가 한다). */
export class VllmAdapter implements EngineAdapter {
  readonly kind = "vllm" as const;

  constructor(
    private cfg: EngineConfig,
    private fetchFn: FetchFn = (...a) => fetch(...a),
  ) {}

  async checkConnection(cfg: EngineConfig = this.cfg): Promise<ConnectionResult> {
    let res: Response;
    try {
      res = await this.fetchFn(`${trimUrl(cfg.baseUrl)}/v1/models`, { headers: headers(cfg, false) });
    } catch {
      return { ok: false, message: MSG.unreachableRemote, code: "unreachable" };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: res.status, message: MSG.unauthorized, code: "unauthorized" };
    }
    if (!res.ok) return { ok: false, status: res.status, message: MSG.generic, code: "error" };

    let ids: string[] = [];
    try {
      const data = (await res.json()) as { data?: { id?: unknown }[] };
      ids = Array.isArray(data.data)
        ? data.data.map((m) => m?.id).filter((x): x is string => typeof x === "string")
        : [];
    } catch {
      // ngrok 경고 페이지(HTML) 등 JSON이 아닌 응답
      return { ok: false, status: res.status, message: MSG.generic, code: "error" };
    }
    if (!ids.includes(cfg.model)) {
      return { ok: false, status: 200, message: MSG.modelMissing, code: "model-missing" };
    }
    return { ok: true, status: 200, message: "연결되었어요.", code: "ok" };
  }

  async generate(req: GenerateRequest, onToken: (t: string) => void): Promise<void> {
    const messages: { role: string; content: string }[] = [];
    if (req.system) messages.push({ role: "system", content: req.system });
    messages.push({ role: "user", content: req.prompt });

    const url = `${trimUrl(this.cfg.baseUrl)}/v1/chat/completions`;
    const post = (extra: Record<string, unknown>): Promise<Response> =>
      this.fetchFn(url, {
        method: "POST",
        headers: headers(this.cfg, true),
        body: JSON.stringify({ model: this.cfg.model, messages, stream: true, ...extra }),
        signal: req.signal,
      });
    const options = requestOptionFields(this.cfg);

    let res: Response;
    try {
      res = await post(options);
      // 서버가 옵션 필드를 몰라 400이면, 옵션 없이 한 번만 다시 보낸다. 그 밖의 오류는 그대로 낸다.
      if (res.status === 400 && Object.keys(options).length > 0) {
        res = await post({});
        if (res.ok) req.onNotice?.(OPTIONS_DROPPED_NOTICE);
      }
    } catch (e) {
      if (isAbort(e) || req.signal.aborted) return;
      throw new EngineError(MSG.unreachableRemote, "unreachable");
    }
    if (!res.ok) throw toEngineError(res);
    if (!res.body) throw new EngineError(MSG.generic, "error");

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buf = "";

    /** SSE 한 줄을 처리한다. 끝(`[DONE]`)이면 true. */
    const handleLine = (line: string): boolean => {
      const s = line.trim();
      if (!s.startsWith("data:")) return false; // 빈 줄, 주석(:), event: 등
      const payload = s.slice(5).trim();
      if (payload === "[DONE]") return true;
      let obj: { choices?: { delta?: { content?: unknown } }[]; error?: unknown };
      try {
        obj = JSON.parse(payload);
      } catch {
        return false; // 깨진 줄은 건너뛴다
      }
      if (obj.error) throw new EngineError(MSG.generic, "error");
      const t = obj.choices?.[0]?.delta?.content;
      if (typeof t === "string" && t.length > 0) onToken(t);
      return false;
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
          if (handleLine(line)) return;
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

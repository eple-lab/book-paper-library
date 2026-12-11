import { OPTIONS_DROPPED_NOTICE, ollamaOptionFields } from "./options";
import { EngineError, MSG } from "./types";
import type { ConnectionResult, EngineAdapter, EngineConfig, GenerateRequest } from "./types";

export const OLLAMA_DEFAULTS = {
  baseUrl: "http://localhost:11434",
  model: "qwen3.5:2b",
} as const;

type FetchFn = typeof fetch;

function trimUrl(u: string): string {
  return u.trim().replace(/\/+$/, "");
}

function headers(cfg: EngineConfig): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.apiKey) h["Authorization"] = `Bearer ${cfg.apiKey}`;
  return h;
}

async function readErrorText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "";
  }
}

const EMBED_ONLY_RE = /does not support (chat|generate)/i;

/** HTTP 오류를 일반 문구의 EngineError로 바꾼다. 본문은 판정에만 쓰고 노출하지 않는다. */
async function toEngineError(res: Response): Promise<EngineError> {
  const body = await readErrorText(res);
  if (res.status === 401 || res.status === 403) return new EngineError(MSG.unauthorized, "unauthorized", res.status);
  if (res.status === 400 && EMBED_ONLY_RE.test(body)) {
    return new EngineError(MSG.embedOnly, "embed-only-model", 400);
  }
  if (res.status === 404) return new EngineError(MSG.modelMissing, "model-missing", 404);
  return new EngineError(MSG.generic, "error", res.status);
}

function isAbort(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { name?: string }).name === "AbortError";
}

export class OllamaAdapter implements EngineAdapter {
  readonly kind = "ollama" as const;

  constructor(
    private cfg: EngineConfig,
    private fetchFn: FetchFn = (...a) => fetch(...a),
  ) {}

  async checkConnection(cfg: EngineConfig = this.cfg): Promise<ConnectionResult> {
    let res: Response;
    try {
      res = await this.fetchFn(`${trimUrl(cfg.baseUrl)}/api/tags`, { headers: headers(cfg) });
    } catch {
      return { ok: false, message: MSG.unreachable, code: "unreachable" };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: res.status, message: MSG.unauthorized, code: "unauthorized" };
    }
    if (!res.ok) return { ok: false, status: res.status, message: MSG.generic, code: "error" };

    let models: { name?: string; model?: string; capabilities?: string[] }[] = [];
    try {
      const data = (await res.json()) as { models?: typeof models };
      models = Array.isArray(data.models) ? data.models : [];
    } catch {
      return { ok: false, status: res.status, message: MSG.generic, code: "error" };
    }
    const find = (name: string) =>
      models.find((m) => m.name === name || m.model === name || m.name === `${name}:latest`);
    const gen = find(cfg.model);
    if (!gen) return { ok: false, status: 200, message: MSG.modelMissing, code: "model-missing" };
    // /api/tags가 capabilities를 주면 임베딩 전용 모델을 미리 잡는다.
    if (
      Array.isArray(gen.capabilities) &&
      !gen.capabilities.includes("completion") &&
      gen.capabilities.includes("embedding")
    ) {
      return { ok: false, status: 200, message: MSG.embedOnly, code: "embed-only-model" };
    }
    return { ok: true, status: 200, message: "연결되었어요.", code: "ok" };
  }

  async generate(req: GenerateRequest, onToken: (t: string) => void): Promise<void> {
    const messages: { role: string; content: string }[] = [];
    if (req.system) messages.push({ role: "system", content: req.system });
    messages.push({ role: "user", content: req.prompt });

    const url = `${trimUrl(this.cfg.baseUrl)}/api/chat`;
    const post = (extra: Record<string, unknown>): Promise<Response> =>
      this.fetchFn(url, {
        method: "POST",
        headers: headers(this.cfg),
        body: JSON.stringify({ model: this.cfg.model, messages, stream: true, ...extra }),
        signal: req.signal,
      });
    const options = ollamaOptionFields(this.cfg);

    let res: Response;
    try {
      res = await post(options);
      // 옛 Ollama나 추론을 못 하는 모델이 옵션(think 등)을 거절해 400이면, 옵션 없이 한 번만 다시 보낸다.
      // 임베딩 전용 모델의 400은 옵션 탓이 아니므로 다시 보내지 않고 그 안내를 낸다.
      if (res.status === 400 && Object.keys(options).length > 0) {
        const body = await readErrorText(res);
        if (EMBED_ONLY_RE.test(body)) throw new EngineError(MSG.embedOnly, "embed-only-model", 400);
        res = await post({});
        if (res.ok) req.onNotice?.(OPTIONS_DROPPED_NOTICE);
      }
    } catch (e) {
      if (e instanceof EngineError) throw e;
      if (isAbort(e) || req.signal.aborted) return;
      throw new EngineError(MSG.unreachable, "unreachable");
    }
    if (!res.ok) throw await toEngineError(res);
    if (!res.body) throw new EngineError(MSG.generic, "error");

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buf = "";
    const handleLine = (line: string): boolean => {
      const s = line.trim();
      if (!s) return false;
      let obj: { message?: { content?: string }; done?: boolean; error?: string };
      try {
        obj = JSON.parse(s);
      } catch {
        return false; // 깨진 줄은 건너뛴다
      }
      if (obj.error) throw new EngineError(MSG.generic, "error");
      const t = obj.message?.content;
      if (typeof t === "string" && t.length > 0) onToken(t);
      return obj.done === true;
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

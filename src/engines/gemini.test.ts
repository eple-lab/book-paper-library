import { describe, expect, it, vi } from "vitest";
import { GEMINI_DEFAULTS, GeminiAdapter } from "./gemini";
import { EngineError } from "./types";
import type { EngineConfig, GenerateRequest } from "./types";

const enc = new TextEncoder();
const KEY = "test-gemini-key";
const cfg: EngineConfig = { baseUrl: GEMINI_DEFAULTS.baseUrl + "/", model: "gemini-test", apiKey: KEY };

type FetchCall = { url: string; init: RequestInit };
function fakeFetch(handler: (url: string, init: RequestInit) => Promise<Response> | Response) {
  const calls: FetchCall[] = [];
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    calls.push({ url, init: init ?? {} });
    return handler(url, init ?? {});
  });
  return { fn: fn as unknown as typeof fetch, calls };
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const sse = (parts: string[]) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const p of parts) c.enqueue(enc.encode(p));
        c.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );
const chunk = (parts: { text: string; thought?: boolean }[]) => `data: ${JSON.stringify({ candidates: [{ content: { parts } }] })}\n\n`;
const req = (over: Partial<GenerateRequest> = {}): GenerateRequest => ({
  prompt: "질문",
  system: "시스템 지시",
  signal: new AbortController().signal,
  ...over,
});
const hdr = (c: FetchCall) => c.init.headers as Record<string, string>;
const body = (c: FetchCall) => JSON.parse(c.init.body as string);

describe("GeminiAdapter.checkConnection", () => {
  it("키가 없으면 요청하지 않고 키가 필요하다고 안내한다", async () => {
    const f = fakeFetch(() => json({}));
    const r = await new GeminiAdapter({ ...cfg, apiKey: undefined }, f.fn).checkConnection();
    expect(f.calls).toHaveLength(0);
    expect(r.ok).toBe(false);
    expect(r.code).toBe("unauthorized");
  });

  it("모델 정보를 키 헤더로 조회하고, 키는 주소에 넣지 않는다", async () => {
    const f = fakeFetch(() => json({ name: "models/gemini-test", supportedGenerationMethods: ["generateContent"] }));
    const r = await new GeminiAdapter(cfg, f.fn).checkConnection();
    expect(r.ok).toBe(true);
    expect(f.calls[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-test");
    expect(f.calls[0].url).not.toContain(KEY);
    expect(hdr(f.calls[0])["x-goog-api-key"]).toBe(KEY);
  });

  it("models/ 접두어는 떼고 경로를 인코딩한다", async () => {
    const f = fakeFetch(() => json({}));
    await new GeminiAdapter({ ...cfg, model: "models/a b" }, f.fn).checkConnection();
    expect(f.calls[0].url.endsWith("/v1beta/models/a%20b")).toBe(true);
  });

  it("잘못된 키(400 API_KEY_INVALID)·403은 키 오류, 404는 모델 없음, 429는 한도 안내", async () => {
    const cases: [Response, string][] = [
      [json({ error: { status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } }, 400), "unauthorized"],
      [json({}, 403), "unauthorized"],
      [json({}, 404), "model-missing"],
      [json({}, 429), "error"],
    ];
    for (const [res, code] of cases) {
      const r = await new GeminiAdapter(cfg, fakeFetch(() => res).fn).checkConnection();
      expect(r.ok).toBe(false);
      expect(r.code).toBe(code);
      expect(r.message).not.toContain(KEY);
    }
  });

  it("대화(generateContent)를 못 하는 모델은 미리 막는다", async () => {
    const f = fakeFetch(() => json({ supportedGenerationMethods: ["embedContent"] }));
    expect((await new GeminiAdapter(cfg, f.fn).checkConnection()).code).toBe("embed-only-model");
  });

  it("네트워크 오류는 연결 실패 안내", async () => {
    const f = fakeFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    expect((await new GeminiAdapter(cfg, f.fn).checkConnection()).code).toBe("unreachable");
  });
});

describe("GeminiAdapter.generate", () => {
  it("streamGenerateContent(SSE)에 시스템 지시·질문·옵션을 보낸다", async () => {
    const f = fakeFetch(() => sse([chunk([{ text: "답" }])]));
    await new GeminiAdapter(cfg, f.fn).generate(req(), () => {});
    expect(f.calls[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-test:streamGenerateContent?alt=sse");
    expect(f.calls[0].init.method).toBe("POST");
    expect(hdr(f.calls[0])["x-goog-api-key"]).toBe(KEY);
    expect(body(f.calls[0])).toEqual({
      contents: [{ role: "user", parts: [{ text: "질문" }] }],
      systemInstruction: { parts: [{ text: "시스템 지시" }] },
      generationConfig: { temperature: 0.3, thinkingConfig: { thinkingLevel: "minimal" } },
    });
  });

  it("조각을 순서대로 넘기고, 추론 조각(thought)과 깨진 줄은 건너뛴다", async () => {
    const f = fakeFetch(() =>
      sse([chunk([{ text: "생각", thought: true }, { text: "하나" }]), "data: {broken\n\n", chunk([{ text: " 둘" }]).slice(0, 20), chunk([{ text: " 둘" }]).slice(20)]),
    );
    let out = "";
    await new GeminiAdapter(cfg, f.fn).generate(req(), (t) => (out += t));
    expect(out).toBe("하나 둘");
  });

  it("옵션을 거절한 400이면 옵션 없이 한 번 더 보내고 안내한다", async () => {
    let n = 0;
    const f = fakeFetch(() => (++n === 1 ? json({ error: { message: "thinking budget not supported" } }, 400) : sse([chunk([{ text: "답" }])])));
    const notices: string[] = [];
    let out = "";
    await new GeminiAdapter(cfg, f.fn).generate(req({ onNotice: (m) => notices.push(m) }), (t) => (out += t));
    expect(f.calls).toHaveLength(2);
    expect("generationConfig" in body(f.calls[1])).toBe(false);
    expect(out).toBe("답");
    expect(notices).toHaveLength(1);
  });

  it("키 오류 400은 다시 보내지 않고 키 오류를 낸다", async () => {
    const f = fakeFetch(() => json({ error: { message: "API key not valid. Please pass a valid API key." } }, 400));
    const e = (await new GeminiAdapter(cfg, f.fn).generate(req(), () => {}).catch((x) => x)) as EngineError;
    expect(f.calls).toHaveLength(1);
    expect(e.code).toBe("unauthorized");
    expect(e.message).not.toContain("API key not valid");
  });

  it("기본 모델은 이름이 고정된 gemini-3.5-flash-lite다(별칭 아님)", () => {
    expect(GEMINI_DEFAULTS.model).toBe("gemini-3.5-flash-lite");
  });

  it("503이면 잠시 뒤 한 번만 다시 보내고, 성공하면 답을 낸다", async () => {
    let n = 0;
    const f = fakeFetch(() => (++n === 1 ? json({ error: { status: "UNAVAILABLE" } }, 503) : sse([chunk([{ text: "답" }])])));
    let out = "";
    await new GeminiAdapter(cfg, f.fn, 0).generate(req(), (t) => (out += t));
    expect(f.calls).toHaveLength(2);
    expect(body(f.calls[1])).toEqual(body(f.calls[0]));
    expect(out).toBe("답");
  });

  it("다시 보내도 503·429면 상태 코드가 든 안내를 낸다(재시도는 한 번)", async () => {
    for (const [status, text] of [
      [503, "(503)"],
      [429, "(429)"],
    ] as const) {
      const f = fakeFetch(() => json({}, status));
      const e = (await new GeminiAdapter(cfg, f.fn, 0).generate(req(), () => {}).catch((x) => x)) as EngineError;
      expect(f.calls).toHaveLength(2);
      expect(e.message).toContain(text);
    }
  });

  it("옵션을 뺀 뒤 503이 나면, 다시 보낼 때도 옵션 없이 보낸다", async () => {
    let n = 0;
    const f = fakeFetch(() => (++n === 1 ? json({}, 400) : n === 2 ? json({}, 503) : sse([chunk([{ text: "답" }])])));
    await new GeminiAdapter(cfg, f.fn, 0).generate(req(), () => {});
    expect(f.calls).toHaveLength(3);
    expect("generationConfig" in body(f.calls[2])).toBe(false);
  });

  it("그 밖의 오류는 HTTP 상태만 붙이고 본문은 보이지 않는다", async () => {
    const f = fakeFetch(() => json({ error: { message: "내부 비밀 정보" } }, 500));
    const e = (await new GeminiAdapter(cfg, f.fn, 0).generate(req(), () => {}).catch((x) => x)) as EngineError;
    expect(f.calls).toHaveLength(1);
    expect(e.message).toContain("HTTP 500");
    expect(e.message).not.toContain("내부 비밀");
  });

  it("재시도 대기 중 취소하면 조용히 끝난다", async () => {
    const ac = new AbortController();
    const f = fakeFetch(() => {
      setTimeout(() => ac.abort(), 0);
      return json({}, 503);
    });
    await expect(new GeminiAdapter(cfg, f.fn, 50).generate(req({ signal: ac.signal }), () => {})).resolves.toBeUndefined();
    expect(f.calls).toHaveLength(1);
  });

  it("스트림 중 error 객체가 오면 일반 오류, 취소하면 조용히 끝난다", async () => {
    const f = fakeFetch(() => sse([`data: ${JSON.stringify({ error: { message: "내부" } })}\n\n`]));
    await expect(new GeminiAdapter(cfg, f.fn).generate(req(), () => {})).rejects.toBeInstanceOf(EngineError);
    const ac = new AbortController();
    ac.abort();
    const g = fakeFetch(() => Promise.reject(Object.assign(new Error("x"), { name: "AbortError" })));
    await expect(new GeminiAdapter(cfg, g.fn).generate(req({ signal: ac.signal }), () => {})).resolves.toBeUndefined();
  });
});

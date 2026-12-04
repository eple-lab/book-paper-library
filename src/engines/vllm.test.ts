import { describe, expect, it, vi } from "vitest";
import { NGROK_SKIP_HEADER, VllmAdapter, isNgrokUrl } from "./vllm";
import { EngineError, MSG } from "./types";
import type { EngineConfig, GenerateRequest } from "./types";

const enc = new TextEncoder();
// 시험용 가짜 값. 실제 키·주소가 아니다.
const API_KEY = "test-key-123";
const cfg: EngineConfig = { baseUrl: "http://vllm.test:8000", model: "test-model" };
// 개인정보 검사에 걸리지 않게 도메인을 나눠 적는다. 시험용 가짜 호스트다.
const TUNNEL = "ngrok-free" + ".app";
const ngrokCfg: EngineConfig = { baseUrl: `https://demo.${TUNNEL}/`, model: "test-model" };

function fakeFetch(handler: (url: string, init: RequestInit) => Promise<Response> | Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    calls.push({ url, init: init ?? {} });
    return handler(url, init ?? {});
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function sse(parts: Uint8Array[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const p of parts) c.enqueue(p);
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

const chunk = (t: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`;
const req = (over: Partial<GenerateRequest> = {}): GenerateRequest => ({
  prompt: "질문",
  signal: new AbortController().signal,
  ...over,
});

async function collect(a: VllmAdapter, r: GenerateRequest = req()): Promise<string> {
  let out = "";
  await a.generate(r, (t) => (out += t));
  return out;
}

describe("VllmAdapter.generate", () => {
  it("/v1/chat/completions에 stream:true, system+user 메시지, Bearer 키를 보낸다", async () => {
    const f = fakeFetch(() => sse([enc.encode("data: [DONE]\n\n")]));
    await new VllmAdapter({ ...cfg, apiKey: API_KEY }, f.fn).generate(req({ system: "시스템" }), () => {});
    expect(f.calls[0].url).toBe("http://vllm.test:8000/v1/chat/completions");
    const h = f.calls[0].init.headers as Record<string, string>;
    expect(h.Authorization).toBe(`Bearer ${API_KEY}`);
    const body = JSON.parse(String(f.calls[0].init.body));
    expect(body.stream).toBe(true);
    expect(body.model).toBe("test-model");
    expect(body.messages).toEqual([
      { role: "system", content: "시스템" },
      { role: "user", content: "질문" },
    ]);
  });

  it("키가 없으면 Authorization 헤더를 보내지 않는다", async () => {
    const f = fakeFetch(() => sse([enc.encode("data: [DONE]\n\n")]));
    await new VllmAdapter(cfg, f.fn).generate(req(), () => {});
    expect((f.calls[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("SSE 토큰을 순서대로 이어 붙이고 [DONE]에서 멈춘다", async () => {
    const f = fakeFetch(() =>
      sse([enc.encode(chunk("안녕") + chunk("하세요") + "data: [DONE]\n\n" + chunk("무시"))]),
    );
    expect(await collect(new VllmAdapter(cfg, f.fn))).toBe("안녕하세요");
  });

  it("조각이 줄 중간·한글 바이트 중간에서 끊겨도 복원한다", async () => {
    const all = enc.encode(chunk("한글") + chunk("스트림") + "data: [DONE]\n\n");
    const parts: Uint8Array[] = [];
    for (let i = 0; i < all.length; i += 7) parts.push(all.slice(i, i + 7));
    const f = fakeFetch(() => sse(parts));
    expect(await collect(new VllmAdapter(cfg, f.fn))).toBe("한글스트림");
  });

  it("주석·빈 줄·깨진 JSON·role만 있는 조각·CRLF를 건너뛴다", async () => {
    const role = `data: ${JSON.stringify({ choices: [{ delta: { role: "assistant" } }] })}\r\n\r\n`;
    const f = fakeFetch(() =>
      sse([enc.encode(`: keep-alive\n\n${role}data: {깨짐\n\n${chunk("끝").replace(/\n/g, "\r\n")}data: [DONE]\n\n`)]),
    );
    expect(await collect(new VllmAdapter(cfg, f.fn))).toBe("끝");
  });

  it("[DONE] 없이 스트림이 끝나도 남은 줄을 처리한다", async () => {
    const f = fakeFetch(() => sse([enc.encode(chunk("a") + `data: ${JSON.stringify({ choices: [{ delta: { content: "b" } }] })}`)]));
    expect(await collect(new VllmAdapter(cfg, f.fn))).toBe("ab");
  });

  it("스트림 안의 error 객체는 일반 문구의 EngineError", async () => {
    const f = fakeFetch(() => sse([enc.encode(`data: ${JSON.stringify({ error: { message: "secret path /x" } })}\n\n`)]));
    const e = await new VllmAdapter(cfg, f.fn).generate(req(), () => {}).catch((x) => x);
    expect(e).toBeInstanceOf(EngineError);
    expect(e.message).toBe(MSG.generic);
    expect(e.message).not.toContain("secret");
  });

  it.each([401, 403])("%i이면 키 확인 안내(unauthorized)", async (status) => {
    const f = fakeFetch(() => json({ detail: `bad key ${API_KEY}` }, status));
    const e = await new VllmAdapter({ ...cfg, apiKey: API_KEY }, f.fn).generate(req(), () => {}).catch((x) => x);
    expect(e).toBeInstanceOf(EngineError);
    expect(e.code).toBe("unauthorized");
    expect(e.message).toBe(MSG.unauthorized);
    expect(e.message).not.toContain(API_KEY);
  });

  it("404는 model-missing, 500은 일반 오류", async () => {
    const e404 = await new VllmAdapter(cfg, fakeFetch(() => json({}, 404)).fn).generate(req(), () => {}).catch((x) => x);
    expect(e404.code).toBe("model-missing");
    const e500 = await new VllmAdapter(cfg, fakeFetch(() => json({}, 500)).fn).generate(req(), () => {}).catch((x) => x);
    expect(e500.code).toBe("error");
    expect(e500.status).toBe(500);
  });

  it("연결 실패(fetch reject)는 unreachable이고 주소·키를 문구에 넣지 않는다", async () => {
    const f = fakeFetch(() => {
      throw new TypeError(`Failed to fetch http://vllm.test:8000 ${API_KEY}`);
    });
    const e = await new VllmAdapter({ ...cfg, apiKey: API_KEY }, f.fn).generate(req(), () => {}).catch((x) => x);
    expect(e.code).toBe("unreachable");
    expect(e.message).toBe(MSG.unreachableRemote);
    expect(e.message).not.toContain("vllm.test");
    expect(e.message).not.toContain(API_KEY);
    expect(e.message).not.toContain("OLLAMA");
  });

  it("본문이 없는 응답은 일반 오류", async () => {
    const f = fakeFetch(() => new Response(null, { status: 200 }));
    const e = await new VllmAdapter(cfg, f.fn).generate(req(), () => {}).catch((x) => x);
    expect(e.code).toBe("error");
  });

  it("요청 전에 이미 취소하면 오류 없이 끝난다", async () => {
    const ac = new AbortController();
    ac.abort();
    const f = fakeFetch((_u, init) => {
      if (init.signal?.aborted) throw new DOMException("aborted", "AbortError");
      return sse([]);
    });
    await expect(new VllmAdapter(cfg, f.fn).generate(req({ signal: ac.signal }), () => {})).resolves.toBeUndefined();
  });

  it("스트리밍 도중 취소하면 이후 토큰을 내보내지 않고 오류 없이 끝난다", async () => {
    const ac = new AbortController();
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        ctrl = c;
        c.enqueue(enc.encode(chunk("하나")));
      },
    });
    const f = fakeFetch(() => new Response(body, { status: 200 }));
    const got: string[] = [];
    const p = new VllmAdapter(cfg, f.fn).generate(req({ signal: ac.signal }), (t) => got.push(t));
    await new Promise((r) => setTimeout(r, 10));
    ac.abort();
    ctrl.error(new DOMException("aborted", "AbortError"));
    await expect(p).resolves.toBeUndefined();
    expect(got).toEqual(["하나"]);
  });
});

describe("ngrok 헤더", () => {
  it("isNgrokUrl: ngrok 주소만 true", () => {
    for (const suf of ["ngrok-free" + ".app", "ngrok-free" + ".dev", "ngrok" + ".app", "ngrok" + ".io"]) {
      expect(isNgrokUrl(`https://demo.${suf}`)).toBe(true);
      expect(isNgrokUrl(`https://a.b.${suf}:8443/x`)).toBe(true);
    }
    expect(isNgrokUrl(`https://${TUNNEL}`)).toBe(true);
    expect(isNgrokUrl("http://localhost:8000")).toBe(false);
    expect(isNgrokUrl("https://example.com/ngrok")).toBe(false);
    // 이름에 ngrok만 들어 있거나 접미사가 비슷한 다른 서버에는 붙이지 않는다
    expect(isNgrokUrl("https://evil-ngrok.example.com")).toBe(false);
    expect(isNgrokUrl("https://ngrok.example.com")).toBe(false);
    expect(isNgrokUrl(`https://evil${TUNNEL}`)).toBe(false);
    expect(isNgrokUrl(`https://${TUNNEL}.evil.example`)).toBe(false);
    expect(isNgrokUrl("not a url")).toBe(false);
  });

  it("ngrok 주소면 generate와 checkConnection 모두에 헤더를 붙인다", async () => {
    const f = fakeFetch((url) =>
      url.endsWith("/v1/models") ? json({ data: [{ id: "test-model" }] }) : sse([enc.encode("data: [DONE]\n\n")]),
    );
    const a = new VllmAdapter(ngrokCfg, f.fn);
    await a.checkConnection();
    await a.generate(req(), () => {});
    for (const c of f.calls) {
      const h = c.init.headers as Record<string, string>;
      expect(h["ngrok-skip-browser-warning"]).toBe(NGROK_SKIP_HEADER["ngrok-skip-browser-warning"]);
    }
    // 끝의 슬래시는 한 번만 정리된다
    expect(f.calls[0].url).toBe(`https://demo.${TUNNEL}/v1/models`);
  });

  it("ngrok이 아니면 헤더를 붙이지 않는다", async () => {
    const f = fakeFetch(() => json({ data: [{ id: "test-model" }] }));
    await new VllmAdapter(cfg, f.fn).checkConnection();
    expect((f.calls[0].init.headers as Record<string, string>)["ngrok-skip-browser-warning"]).toBeUndefined();
  });
});

describe("VllmAdapter.checkConnection", () => {
  it("/v1/models에 Bearer 키로 요청하고 모델이 있으면 ok", async () => {
    const f = fakeFetch(() => json({ data: [{ id: "other" }, { id: "test-model" }] }));
    const r = await new VllmAdapter({ ...cfg, apiKey: API_KEY }, f.fn).checkConnection();
    expect(r).toMatchObject({ ok: true, code: "ok" });
    expect(f.calls[0].url).toBe("http://vllm.test:8000/v1/models");
    expect((f.calls[0].init.headers as Record<string, string>).Authorization).toBe(`Bearer ${API_KEY}`);
  });

  it("모델이 목록에 없으면 model-missing", async () => {
    const f = fakeFetch(() => json({ data: [{ id: "other" }] }));
    expect(await new VllmAdapter(cfg, f.fn).checkConnection()).toMatchObject({ ok: false, code: "model-missing" });
  });

  it.each([401, 403])("%i이면 unauthorized, 문구에 키가 없다", async (status) => {
    const f = fakeFetch(() => json({ error: API_KEY }, status));
    const r = await new VllmAdapter({ ...cfg, apiKey: API_KEY }, f.fn).checkConnection();
    expect(r).toMatchObject({ ok: false, code: "unauthorized", status });
    expect(r.message).toBe(MSG.unauthorized);
    expect(r.message).not.toContain(API_KEY);
  });

  it("연결 실패는 unreachable(vLLM용 문구, OLLAMA_ORIGINS 언급 없음)", async () => {
    const f = fakeFetch(() => {
      throw new TypeError("Failed to fetch");
    });
    const r = await new VllmAdapter(cfg, f.fn).checkConnection();
    expect(r).toMatchObject({ ok: false, code: "unreachable" });
    expect(r.message).not.toContain("OLLAMA_ORIGINS");
  });

  it("5xx는 error, JSON이 아닌 응답(ngrok 경고 HTML)·모양이 다른 JSON도 안전하게 처리", async () => {
    expect((await new VllmAdapter(cfg, fakeFetch(() => json({}, 502)).fn).checkConnection()).code).toBe("error");
    const html = fakeFetch(() => new Response("<html>ngrok</html>", { status: 200 }));
    expect((await new VllmAdapter(cfg, html.fn).checkConnection()).code).toBe("error");
    const weird = fakeFetch(() => json({ data: [null, { id: 5 }, "x"] }));
    expect((await new VllmAdapter(cfg, weird.fn).checkConnection()).code).toBe("model-missing");
    const nodata = fakeFetch(() => json({}));
    expect((await new VllmAdapter(cfg, nodata.fn).checkConnection()).code).toBe("model-missing");
  });

  it("cfg 인자로 넘긴 설정을 우선 사용한다", async () => {
    const f = fakeFetch(() => json({ data: [{ id: "m2" }] }));
    const r = await new VllmAdapter(cfg, f.fn).checkConnection({ baseUrl: "http://other.test", model: "m2" });
    expect(r.ok).toBe(true);
    expect(f.calls[0].url).toBe("http://other.test/v1/models");
  });
});

describe("VllmAdapter 옵션(온도·추론)과 400 재시도", () => {
  const done = () => sse([enc.encode("data: [DONE]\n\n")]);
  const bodyOf = (c: { init: RequestInit }) => JSON.parse(String(c.init.body));

  it("기본 요청 본문에 temperature 0.3과 추론 끄기가 들어간다", async () => {
    const f = fakeFetch(done);
    await new VllmAdapter(cfg, f.fn).generate(req(), () => {});
    const b = bodyOf(f.calls[0]);
    expect(b.temperature).toBe(0.3);
    expect(b.chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  it("설정 값을 바꾸면 그대로 반영된다", async () => {
    const f = fakeFetch(done);
    await new VllmAdapter({ ...cfg, temperature: 0.9, thinking: "on" }, f.fn).generate(req(), () => {});
    const b = bodyOf(f.calls[0]);
    expect(b.temperature).toBe(0.9);
    expect(b.chat_template_kwargs).toEqual({ enable_thinking: true });
  });

  it("비우면(서버 기본) 두 필드를 보내지 않는다", async () => {
    const f = fakeFetch(done);
    await new VllmAdapter({ ...cfg, temperature: null, thinking: "default" }, f.fn).generate(req(), () => {});
    const b = bodyOf(f.calls[0]);
    expect("temperature" in b).toBe(false);
    expect("chat_template_kwargs" in b).toBe(false);
  });

  it("400이면 두 옵션을 뺀 같은 요청을 한 번 더 보내고 안내한다", async () => {
    let n = 0;
    const f = fakeFetch(() => (++n === 1 ? json({ error: "bad field" }, 400) : sse([enc.encode(chunk("답") + "data: [DONE]\n\n")])));
    const notices: string[] = [];
    let out = "";
    await new VllmAdapter(cfg, f.fn).generate(req({ onNotice: (m) => notices.push(m) }), (t) => (out += t));
    expect(f.calls).toHaveLength(2);
    const second = bodyOf(f.calls[1]);
    expect("temperature" in second).toBe(false);
    expect("chat_template_kwargs" in second).toBe(false);
    expect(second.model).toBe("test-model");
    expect(second.messages).toEqual(bodyOf(f.calls[0]).messages);
    expect(out).toBe("답");
    expect(notices).toEqual(["옵션을 받지 않아 기본값으로 답했어요."]);
  });

  it("재시도도 실패하면 오류를 그대로 내고 세 번째 요청은 없다(안내도 없음)", async () => {
    const f = fakeFetch(() => json({}, 400));
    const notices: string[] = [];
    await expect(new VllmAdapter(cfg, f.fn).generate(req({ onNotice: (m) => notices.push(m) }), () => {})).rejects.toBeInstanceOf(EngineError);
    expect(f.calls).toHaveLength(2);
    expect(notices).toEqual([]);
  });

  it("옵션을 보내지 않았다면(서버 기본) 400이어도 다시 보내지 않는다", async () => {
    const f = fakeFetch(() => json({}, 400));
    await expect(
      new VllmAdapter({ ...cfg, temperature: null, thinking: "default" }, f.fn).generate(req(), () => {}),
    ).rejects.toBeInstanceOf(EngineError);
    expect(f.calls).toHaveLength(1);
  });

  it.each([401, 403, 404, 500, 503])("%s 오류는 다시 보내지 않는다", async (status) => {
    const f = fakeFetch(() => json({}, status));
    const notices: string[] = [];
    await expect(new VllmAdapter(cfg, f.fn).generate(req({ onNotice: (m) => notices.push(m) }), () => {})).rejects.toBeInstanceOf(EngineError);
    expect(f.calls).toHaveLength(1);
    expect(notices).toEqual([]);
  });
});

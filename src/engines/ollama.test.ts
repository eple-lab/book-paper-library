import { describe, expect, it, vi } from "vitest";
import { OllamaAdapter } from "./ollama";
import { EngineError } from "./types";
import type { EngineConfig, GenerateRequest } from "./types";

const enc = new TextEncoder();
const API_KEY = "test-key-123";
const baseCfg: EngineConfig = {
  baseUrl: "http://localhost:11434",
  model: "llama3.2",
};

type FetchCall = { url: string; init: RequestInit };

/** 가짜 fetch. handler는 (url, init)을 받아 Response를 돌려준다. 호출 기록을 calls에 남긴다. */
function fakeFetch(handler: (url: string, init: RequestInit) => Promise<Response> | Response) {
  const calls: FetchCall[] = [];
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    calls.push({ url, init: init ?? {} });
    return handler(url, init ?? {});
  });
  return { fn: fn as unknown as typeof fetch, mock: fn, calls };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** 바이트 조각들을 차례로 내보내고 닫는 스트림 */
function streamOf(parts: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const p of parts) controller.enqueue(p);
      controller.close();
    },
  });
}

function ndjsonResponse(parts: Uint8Array[]): Response {
  return new Response(streamOf(parts), { status: 200, headers: { "Content-Type": "application/x-ndjson" } });
}

function indexOfBytes(hay: Uint8Array, needle: Uint8Array): number {
  outer: for (let i = 0; i <= hay.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (hay[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function req(over: Partial<GenerateRequest> = {}): GenerateRequest {
  return { prompt: "질문입니다", system: "시스템 지시", signal: new AbortController().signal, ...over };
}

/** generate가 던진 오류를 꺼낸다(성공 시 undefined). */
async function errorOf(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
    return undefined;
  } catch (e) {
    return e;
  }
}

describe("OllamaAdapter.generate", () => {
  it("POST {baseUrl}/api/chat 에 model, stream:true, system·user 메시지를 보낸다 (끝 슬래시는 제거)", async () => {
    const f = fakeFetch(() => ndjsonResponse([enc.encode('{"done":true}\n')]));
    const adapter = new OllamaAdapter({ ...baseCfg, baseUrl: "http://localhost:11434/" }, f.fn);

    await adapter.generate(req({ prompt: "사용자 질문", system: "시스템 지시" }), () => {});

    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].url).toBe("http://localhost:11434/api/chat");
    expect(f.calls[0].init.method).toBe("POST");
    expect(JSON.parse(f.calls[0].init.body as string)).toEqual({
      model: "llama3.2",
      stream: true,
      think: false,
      options: { temperature: 0.3 },
      messages: [
        { role: "system", content: "시스템 지시" },
        { role: "user", content: "사용자 질문" },
      ],
    });
  });

  it("토큰을 순서대로 onToken에 넘기고 done:true에서 멈춘다", async () => {
    const lines = [
      '{"message":{"content":"하나"},"done":false}\n',
      '{"message":{"content":" 둘"},"done":false}\n',
      '{"message":{"content":" 셋"},"done":true}\n',
      '{"message":{"content":" 넷은 무시"},"done":false}\n',
    ];
    const f = fakeFetch(() => ndjsonResponse(lines.map((l) => enc.encode(l))));
    const adapter = new OllamaAdapter(baseCfg, f.fn);
    const tokens: string[] = [];

    await adapter.generate(req(), (t) => tokens.push(t));

    expect(tokens).toEqual(["하나", " 둘", " 셋"]);
  });

  it("줄이 여러 청크에 걸쳐 나뉘고 한글 3바이트 문자가 중간에서 잘려도 올바르게 이어 붙인다", async () => {
    const full = enc.encode(
      '{"message":{"content":"안녕"}}\n{"message":{"content":" 세계!"}}\n{"message":{"content":"끝"},"done":true}\n',
    );
    // 두 번째 줄 JSON 중간(content 키 근처)과 "녕"(3바이트)의 한가운데에서 자른다.
    const secondLineMid = indexOfBytes(full, enc.encode('{"message":{"content":" 세계!"}}')) + 12;
    const inKorean = indexOfBytes(full, enc.encode("녕")) + 1;
    expect(inKorean).toBeGreaterThan(0);
    expect(secondLineMid).toBeGreaterThan(inKorean);

    const parts = [full.slice(0, inKorean), full.slice(inKorean, secondLineMid), full.slice(secondLineMid)];
    const f = fakeFetch(() => ndjsonResponse(parts));
    const adapter = new OllamaAdapter(baseCfg, f.fn);
    const tokens: string[] = [];

    await adapter.generate(req(), (t) => tokens.push(t));

    expect(tokens).toEqual(["안녕", " 세계!", "끝"]);
  });

  it("AbortSignal이 스트림 중에 중단되면 던지지 않고 resolve하며 더 이상 토큰을 보내지 않는다", async () => {
    const ac = new AbortController();
    const f = fakeFetch((_url, init) => {
      const signal = init.signal as AbortSignal;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          // 실제 fetch처럼 중단되면 본문 스트림이 AbortError로 끊긴다.
          signal.addEventListener("abort", () => {
            controller.error(new DOMException("The operation was aborted.", "AbortError"));
          });
          // 줄마다 따로 넣어, 중단 뒤에도 버퍼에 남은 줄이 나오지 않는지 본다.
          controller.enqueue(enc.encode('{"message":{"content":"첫"}}\n'));
          controller.enqueue(enc.encode('{"message":{"content":"둘째"}}\n'));
          controller.enqueue(enc.encode('{"message":{"content":"셋째"}}\n'));
        },
      });
      return new Response(stream, { status: 200 });
    });
    const adapter = new OllamaAdapter(baseCfg, f.fn);
    const tokens: string[] = [];

    const err = await errorOf(
      adapter.generate(req({ signal: ac.signal }), (t) => {
        tokens.push(t);
        if (tokens.length === 1) ac.abort();
      }),
    );

    expect(err).toBeUndefined();
    expect(tokens).toEqual(["첫"]);
  });

  it("fetch가 AbortError를 던지면 조용히 resolve한다", async () => {
    const abortErr = Object.assign(new Error("aborted"), { name: "AbortError" });
    const f = fakeFetch(async () => {
      throw abortErr;
    });
    const adapter = new OllamaAdapter(baseCfg, f.fn);
    const onToken = vi.fn();

    await expect(adapter.generate(req(), onToken)).resolves.toBeUndefined();
    expect(onToken).not.toHaveBeenCalled();
  });

  it("fetch가 TypeError를 던지면 code 'unreachable'의 EngineError로 바꾸고, 주소와 키를 메시지에 넣지 않는다", async () => {
    const cfg: EngineConfig = { ...baseCfg, baseUrl: "http://127.0.0.1:11434", apiKey: API_KEY };
    const f = fakeFetch(async () => {
      throw new TypeError("fetch failed");
    });
    const adapter = new OllamaAdapter(cfg, f.fn);

    const err = await errorOf(adapter.generate(req(), () => {}));

    expect(err).toBeInstanceOf(EngineError);
    expect((err as EngineError).code).toBe("unreachable");
    expect((err as EngineError).message).not.toContain("127.0.0.1");
    expect((err as EngineError).message).not.toContain(API_KEY);
  });

  it("400 응답이 '지원하지 않는다'는 본문이면 embed-only-model과 '대화용 모델' 안내를 준다", async () => {
    const f = fakeFetch(
      () =>
        new Response('{"error":"\\"embeddinggemma-2:270m\\" does not support chat"}', {
          status: 400,
        }),
    );
    const adapter = new OllamaAdapter(baseCfg, f.fn);

    const err = (await errorOf(adapter.generate(req(), () => {}))) as EngineError;

    expect(err).toBeInstanceOf(EngineError);
    expect(err.code).toBe("embed-only-model");
    expect(err.status).toBe(400);
    expect(err.message).toContain("대화용 모델");
  });

  it("401 응답은 code 'unauthorized'이고 메시지에 키가 없다", async () => {
    const cfg: EngineConfig = { ...baseCfg, apiKey: API_KEY };
    const f = fakeFetch(() => new Response(`invalid key ${API_KEY}`, { status: 401 }));
    const adapter = new OllamaAdapter(cfg, f.fn);

    const err = (await errorOf(adapter.generate(req(), () => {}))) as EngineError;

    expect(err.code).toBe("unauthorized");
    expect(err.message).not.toContain(API_KEY);
  });

  it("500 응답은 code 'error'이고 일반 문구만 쓴다", async () => {
    const f = fakeFetch(() => new Response("internal stack trace at /srv/app/secret.js", { status: 500 }));
    const adapter = new OllamaAdapter(baseCfg, f.fn);

    const err = (await errorOf(adapter.generate(req(), () => {}))) as EngineError;

    expect(err).toBeInstanceOf(EngineError);
    expect(err.code).toBe("error");
    expect(err.status).toBe(500);
    expect(err.message).not.toContain("secret.js");
    expect(err.message).not.toContain("stack trace");
  });

  it("스트림 줄에 error 필드가 있으면 EngineError를 던지고 원문 오류를 노출하지 않는다", async () => {
    const f = fakeFetch(() =>
      ndjsonResponse([enc.encode('{"message":{"content":"앞"}}\n'), enc.encode('{"error":"leak-token-xyz"}\n')]),
    );
    const adapter = new OllamaAdapter(baseCfg, f.fn);
    const tokens: string[] = [];

    const err = (await errorOf(adapter.generate(req(), (t) => tokens.push(t)))) as EngineError;

    expect(err).toBeInstanceOf(EngineError);
    expect(err.code).toBe("error");
    expect(err.message).not.toContain("leak-token");
    expect(err.message).not.toContain("x");
    expect(tokens).toEqual(["앞"]);
  });

  it("깨진 JSON 줄은 건너뛰고 나머지 토큰을 계속 보낸다", async () => {
    const f = fakeFetch(() =>
      ndjsonResponse([
        enc.encode('{"message":{"content":"A"}}\n{broken json\n{"message":{"content":"B"},"done":true}\n'),
      ]),
    );
    const adapter = new OllamaAdapter(baseCfg, f.fn);
    const tokens: string[] = [];

    await adapter.generate(req(), (t) => tokens.push(t));

    expect(tokens).toEqual(["A", "B"]);
  });
});

describe("OllamaAdapter.checkConnection", () => {
  const tags = (models: unknown[]) => jsonResponse({ models });

  it("GET /api/tags가 성공하고 모델이 있으면 ok true", async () => {
    const f = fakeFetch(() => tags([{ name: "llama3.2:latest", model: "llama3.2:latest" }]));
    const adapter = new OllamaAdapter(baseCfg, f.fn);

    const res = await adapter.checkConnection();

    expect(res.ok).toBe(true);
    expect(res.code).toBe("ok");
    expect(f.calls[0].url).toBe("http://localhost:11434/api/tags");
  });

  it("모델이 목록에 없으면 code 'model-missing'", async () => {
    const f = fakeFetch(() => tags([{ name: "other-model:7b" }]));
    const adapter = new OllamaAdapter(baseCfg, f.fn);

    const res = await adapter.checkConnection();

    expect(res.ok).toBe(false);
    expect(res.code).toBe("model-missing");
  });

  it("fetch가 던지면 code 'unreachable'", async () => {
    const f = fakeFetch(async () => {
      throw new TypeError("fetch failed");
    });
    const adapter = new OllamaAdapter(baseCfg, f.fn);

    const res = await adapter.checkConnection();

    expect(res.ok).toBe(false);
    expect(res.code).toBe("unreachable");
  });

  it("401이면 code 'unauthorized'", async () => {
    const f = fakeFetch(() => new Response("nope", { status: 401 }));
    const adapter = new OllamaAdapter({ ...baseCfg, apiKey: API_KEY }, f.fn);

    const res = await adapter.checkConnection();

    expect(res.ok).toBe(false);
    expect(res.code).toBe("unauthorized");
    expect(res.message).not.toContain(API_KEY);
  });

  it("선택한 모델이 embedding 기능만 있으면 code 'embed-only-model'", async () => {
    const f = fakeFetch(() => tags([{ name: "llama3.2:latest", capabilities: ["embedding"] }]));
    const adapter = new OllamaAdapter(baseCfg, f.fn);

    const res = await adapter.checkConnection();

    expect(res.ok).toBe(false);
    expect(res.code).toBe("embed-only-model");
  });

  it("apiKey가 있을 때만 'Authorization: Bearer <key>'를 보낸다", async () => {
    const withKey = fakeFetch(() => tags([{ name: "llama3.2" }]));
    await new OllamaAdapter({ ...baseCfg, apiKey: API_KEY }, withKey.fn).checkConnection();
    const h1 = withKey.calls[0].init.headers as Record<string, string>;
    expect(h1.Authorization).toBe(`Bearer ${API_KEY}`);

    const noKey = fakeFetch(() => tags([{ name: "llama3.2" }]));
    await new OllamaAdapter(baseCfg, noKey.fn).checkConnection();
    const h2 = noKey.calls[0].init.headers as Record<string, string>;
    expect(h2.Authorization).toBeUndefined();
  });

  it("generate 요청에도 apiKey가 있으면 Authorization 헤더를 붙인다", async () => {
    const f = fakeFetch(() => ndjsonResponse([enc.encode('{"done":true}\n')]));
    await new OllamaAdapter({ ...baseCfg, apiKey: API_KEY }, f.fn).generate(req(), () => {});
    const h = f.calls[0].init.headers as Record<string, string>;
    expect(h.Authorization).toBe(`Bearer ${API_KEY}`);
  });
});

describe("OllamaAdapter 옵션(온도·추론)과 400 재시도", () => {
  const body = (c: FetchCall) => JSON.parse(c.init.body as string);
  const done = () => ndjsonResponse([enc.encode('{"message":{"content":"답"},"done":true}\n')]);

  it("온도 0.7·추론 켜기는 options.temperature와 think:true로 보낸다", async () => {
    const f = fakeFetch(done);
    await new OllamaAdapter({ ...baseCfg, temperature: 0.7, thinking: "on" }, f.fn).generate(req(), () => {});
    expect(body(f.calls[0]).options).toEqual({ temperature: 0.7 });
    expect(body(f.calls[0]).think).toBe(true);
  });

  it("온도 null·추론 서버 기본이면 두 필드를 보내지 않는다", async () => {
    const f = fakeFetch(done);
    await new OllamaAdapter({ ...baseCfg, temperature: null, thinking: "default" }, f.fn).generate(req(), () => {});
    expect("options" in body(f.calls[0])).toBe(false);
    expect("think" in body(f.calls[0])).toBe(false);
  });

  it("400이면 옵션을 뺀 요청을 한 번 더 보내고 안내한다", async () => {
    let n = 0;
    const f = fakeFetch(() => (++n === 1 ? jsonResponse({ error: "\"think\" is not supported" }, 400) : done()));
    const notices: string[] = [];
    let out = "";
    await new OllamaAdapter(baseCfg, f.fn).generate(req({ onNotice: (m) => notices.push(m) }), (t) => (out += t));
    expect(f.calls).toHaveLength(2);
    expect("think" in body(f.calls[1])).toBe(false);
    expect("options" in body(f.calls[1])).toBe(false);
    expect(out).toBe("답");
    expect(notices).toHaveLength(1);
  });

  it("임베딩 전용 모델의 400은 다시 보내지 않고 그 안내를 낸다", async () => {
    const f = fakeFetch(() => jsonResponse({ error: "\"x\" does not support chat" }, 400));
    const e = await errorOf(new OllamaAdapter(baseCfg, f.fn).generate(req(), () => {}));
    expect(f.calls).toHaveLength(1);
    expect((e as EngineError).code).toBe("embed-only-model");
  });

  it("다시 보낸 요청도 400이면 오류를 낸다(무한 재시도 없음)", async () => {
    const f = fakeFetch(() => jsonResponse({ error: "bad" }, 400));
    const e = await errorOf(new OllamaAdapter(baseCfg, f.fn).generate(req(), () => {}));
    expect(f.calls).toHaveLength(2);
    expect(e).toBeInstanceOf(EngineError);
  });
});

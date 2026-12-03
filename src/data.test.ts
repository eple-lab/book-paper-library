import { describe, it, expect, vi, afterEach } from "vitest";
import { loadChunks, loadVectorstore } from "./data";

afterEach(() => {
  vi.unstubAllGlobals();
});

const jsonRes = (body: unknown, ok = true) => ({
  ok,
  json: async () => body,
});

const chunk = (id: string) => ({
  id,
  kind: "book",
  title: "제목",
  url: "https://example.com/" + id,
  section: "1장",
  text: "본문",
});

describe("loadVectorstore", () => {
  it("정상 파일이면 model, dimensions, docPrefix, vectors를 돌려준다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonRes({
          model: "m1",
          dimensions: 3,
          docPrefix: "title: none | text: ",
          items: [
            { id: "BP-001", hash: "h1", vector: [1, 0, 0] },
            { id: "BP-002", hash: "h2", vector: [0, 1, 0] },
          ],
        }),
      ),
    );
    const v = await loadVectorstore();
    expect(v).toEqual({
      model: "m1",
      dimensions: 3,
      docPrefix: "title: none | text: ",
      vectors: { "BP-001": [1, 0, 0], "BP-002": [0, 1, 0] },
    });
  });

  it("docPrefix가 없으면 빈 문자열이다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonRes({ model: "m1", dimensions: 2, items: [{ id: "BP-001", hash: "h", vector: [1, 2] }] })),
    );
    const v = await loadVectorstore();
    expect(v?.docPrefix).toBe("");
  });

  it("차원이 맞지 않거나 숫자가 아닌 항목은 건너뛴다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonRes({
          model: "m1",
          dimensions: 3,
          items: [
            { id: "BP-001", hash: "h", vector: [1, 0, 0] },
            { id: "BP-002", hash: "h", vector: [1, 0] },
            { id: "BP-003", hash: "h", vector: [1, "x", 0] },
          ],
        }),
      ),
    );
    const v = await loadVectorstore();
    expect(Object.keys(v!.vectors)).toEqual(["BP-001"]);
  });

  it("모든 항목이 잘못되었으면 null이다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonRes({ model: "m1", dimensions: 3, items: [{ id: "BP-001", hash: "h", vector: [1] }] })),
    );
    expect(await loadVectorstore()).toBeNull();
  });

  it("res.ok가 false면 null이다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonRes({}, false)));
    expect(await loadVectorstore()).toBeNull();
  });

  it("fetch가 reject되면 null이다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network"))));
    expect(await loadVectorstore()).toBeNull();
  });

  it("json()이 throw하면(HTML 응답) null이다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => {
          throw new SyntaxError("Unexpected token <");
        },
      })),
    );
    expect(await loadVectorstore()).toBeNull();
  });

  it.each([
    ["dimensions 없음", { items: [] }],
    ["dimensions 0", { dimensions: 0, items: [] }],
    ["dimensions 소수", { dimensions: 1.5, items: [] }],
    ["items가 배열이 아님", { dimensions: 3, items: "nope" }],
  ])("%s이면 null이다", async (_name, body) => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonRes(body)));
    expect(await loadVectorstore()).toBeNull();
  });
});

describe("loadChunks", () => {
  it("정상 배열이면 source가 chunks.json이다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonRes([chunk("BP-001"), chunk("BP-002")])),
    );
    const r = await loadChunks();
    expect(r.source).toBe("chunks.json");
    expect(r.chunks.map((c) => c.id)).toEqual(["BP-001", "BP-002"]);
  });

  it("chunks.json 요청이 실패하면 샘플을 읽는다", async () => {
    const sample = [chunk("BP-009")];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("chunks.sample.json")) return jsonRes(sample);
        return jsonRes({}, false);
      }),
    );
    const r = await loadChunks();
    expect(r.source).toBe("chunks.sample.json");
    expect(r.chunks).toEqual(sample);
  });

  it("잘못된 id(X-1)를 가진 항목은 걸러낸다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonRes([chunk("BP-001"), chunk("X-1")])),
    );
    const r = await loadChunks();
    expect(r.source).toBe("chunks.json");
    expect(r.chunks.map((c) => c.id)).toEqual(["BP-001"]);
  });
});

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
  authors: ["저자"],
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

describe("청크 스키마 검증", () => {
  /** chunks.json에만 entry를 돌려주고 샘플은 실패시킨 뒤 loadChunks를 부른다. */
  async function loadOne(entry: unknown) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("chunks.sample.json")) return jsonRes([], false);
        return jsonRes([entry]);
      }),
    );
    return loadChunks();
  }

  const validBook = () => ({
    ...chunk("BP-001"),
    translators: ["역자"],
    publisher: "출판사",
    aliases: ["별칭"],
    authorAliases: ["저자 별칭"],
  });

  it("정상: 새 필드가 모두 있는 책이 통과한다", async () => {
    const entry = validBook();
    const r = await loadOne(entry);
    expect(r.source).toBe("chunks.json");
    expect(r.chunks).toEqual([entry]);
  });

  it("정상: 선택 필드가 없는 책·논문이 통과한다", async () => {
    const book = chunk("BP-001");
    const paper = { ...chunk("BP-002"), kind: "paper" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("chunks.sample.json")) return jsonRes([], false);
        return jsonRes([book, paper]);
      }),
    );
    const r = await loadChunks();
    expect(r.chunks).toEqual([book, paper]);
  });

  it("정상: 논문(kind=paper)에는 aliases·authorAliases를 쓸 수 있다", async () => {
    const entry = { ...chunk("BP-001"), kind: "paper", aliases: ["별칭"], authorAliases: ["저자 별칭"] };
    const r = await loadOne(entry);
    expect(r.chunks).toEqual([entry]);
  });

  it("authors는 필수 문자열 배열이며 1개 이상이다", async () => {
    const noAuthors: Record<string, unknown> = { ...chunk("BP-001") };
    delete noAuthors.authors;
    expect((await loadOne(noAuthors)).chunks).toEqual([]);
    expect((await loadOne({ ...chunk("BP-001"), authors: [] })).chunks).toEqual([]);
    expect((await loadOne({ ...chunk("BP-001"), authors: null })).chunks).toEqual([]);
  });

  it("빈 문자열(공백만 포함)을 금지한다", async () => {
    const blanks = ["", " ", "   ", "\t", "\n", " \t\n "];
    for (const blank of blanks) {
      expect((await loadOne({ ...chunk("BP-001"), title: blank })).chunks).toEqual([]);
      expect((await loadOne({ ...chunk("BP-001"), authors: [blank] })).chunks).toEqual([]);
      expect((await loadOne({ ...chunk("BP-001"), translators: [blank] })).chunks).toEqual([]);
      expect((await loadOne({ ...chunk("BP-001"), publisher: blank })).chunks).toEqual([]);
      expect((await loadOne({ ...chunk("BP-001"), aliases: [blank] })).chunks).toEqual([]);
      expect((await loadOne({ ...chunk("BP-001"), authorAliases: [blank] })).chunks).toEqual([]);
    }
  });

  it("문자열이 아닌 타입을 거부한다", async () => {
    const badValues = [123, null, true, {}, [], ["x", 1], [null], [{}], [[]]];
    for (const bad of badValues) {
      expect((await loadOne({ ...chunk("BP-001"), authors: bad })).chunks).toEqual([]);
    }
    // authors 자체가 배열이 아닌 경우
    expect((await loadOne({ ...chunk("BP-001"), authors: "저자" })).chunks).toEqual([]);
    expect((await loadOne({ ...chunk("BP-001"), authors: [["저자"]] })).chunks).toEqual([]);
    // 선택 필드 타입
    for (const bad of [123, null, "x", {}, ["x", 1], [null], true]) {
      expect((await loadOne({ ...chunk("BP-001"), translators: bad })).chunks).toEqual([]);
      expect((await loadOne({ ...chunk("BP-001"), aliases: bad })).chunks).toEqual([]);
      expect((await loadOne({ ...chunk("BP-001"), authorAliases: bad })).chunks).toEqual([]);
    }
    for (const bad of [123, null, true, {}, []]) {
      expect((await loadOne({ ...chunk("BP-001"), publisher: bad })).chunks).toEqual([]);
    }
    // title 타입
    expect((await loadOne({ ...chunk("BP-001"), title: 123 })).chunks).toEqual([]);
    expect((await loadOne({ ...chunk("BP-001"), title: null })).chunks).toEqual([]);
  });

  it("이름·별칭·출판사 하나당 100자 이하", async () => {
    const name100 = "가".repeat(100);
    const name101 = "가".repeat(101);
    expect((await loadOne({ ...chunk("BP-001"), authors: [name100] })).chunks).toHaveLength(1);
    expect((await loadOne({ ...chunk("BP-001"), authors: [name101] })).chunks).toEqual([]);
    expect((await loadOne({ ...chunk("BP-001"), authors: ["저자", name101] })).chunks).toEqual([]);
    expect((await loadOne({ ...chunk("BP-001"), translators: [name101] })).chunks).toEqual([]);
    expect((await loadOne({ ...chunk("BP-001"), publisher: name101 })).chunks).toEqual([]);
    expect((await loadOne({ ...chunk("BP-001"), publisher: name100 })).chunks).toHaveLength(1);
    expect((await loadOne({ ...chunk("BP-001"), aliases: [name101] })).chunks).toEqual([]);
    expect((await loadOne({ ...chunk("BP-001"), authorAliases: [name101] })).chunks).toEqual([]);
  });

  it("title은 200자 이하", async () => {
    const title200 = "제".repeat(200);
    const title201 = "제".repeat(201);
    expect((await loadOne({ ...chunk("BP-001"), title: title200 })).chunks).toHaveLength(1);
    expect((await loadOne({ ...chunk("BP-001"), title: title201 })).chunks).toEqual([]);
  });

  it("배열 하나당 50개 이하", async () => {
    const list50 = Array.from({ length: 50 }, (_, i) => `이름${i}`);
    const list51 = Array.from({ length: 51 }, (_, i) => `이름${i}`);
    expect((await loadOne({ ...chunk("BP-001"), authors: list50 })).chunks).toHaveLength(1);
    expect((await loadOne({ ...chunk("BP-001"), authors: list51 })).chunks).toEqual([]);
    for (const field of ["translators", "aliases", "authorAliases"] as const) {
      expect((await loadOne({ ...chunk("BP-001"), [field]: list50 })).chunks).toHaveLength(1);
      expect((await loadOne({ ...chunk("BP-001"), [field]: list51 })).chunks).toEqual([]);
    }
  });

  it("kind가 paper인데 translators나 publisher가 있으면 검증 실패", async () => {
    const paper = { ...chunk("BP-001"), kind: "paper" };
    expect((await loadOne(paper)).chunks).toHaveLength(1);
    expect((await loadOne({ ...paper, translators: ["역자"] })).chunks).toEqual([]);
    expect((await loadOne({ ...paper, translators: [] })).chunks).toEqual([]);
    expect((await loadOne({ ...paper, publisher: "출판사" })).chunks).toEqual([]);
    // 책(kind=book)은 translators·publisher를 쓸 수 있다
    expect((await loadOne({ ...chunk("BP-001"), translators: ["역자"], publisher: "출판사" })).chunks).toHaveLength(1);
  });

  it("특수문자 값은 통과하되 변형 없이 보존한다", async () => {
    const special = `<script>alert("x")</script> & '따옴표' "큰따옴표" \`백틱\` <b>태그</b> \\ / ? # @ ; : , . ! ~ + = - _ | ☃ 😀`;
    const entry = {
      ...chunk("BP-001"),
      title: special,
      authors: [special, `O'Brien`, `A&B`, `"Q"`, `<i>x</i>`],
      translators: [`<u>역자</u>`, `역자 & 역자`, `"옮김"`],
      publisher: `<em>출판사</em> & 'Co'`,
      aliases: [special, `<img src=x onerror=alert(1)>`],
      authorAliases: [`<svg/onload=alert(1)>`, `'`, `"`, `&`, `<`, `>`],
      section: `<section>${special}</section>`,
      text: `본문 <b>굵게</b> & '인용' "큰" \`백틱\` ${special}`,
    };
    const r = await loadOne(entry);
    expect(r.chunks).toEqual([entry]);
    expect(r.chunks[0]).toStrictEqual(entry);
  });
});


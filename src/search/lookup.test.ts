import { describe, expect, it } from "vitest";
import type { Chunk } from "../types";
import { DEFAULT_LOOKUP, buildLookupIndex, lookupBook, lookupScores } from "./lookup";

function chunk(over: Partial<Chunk> & { id: string; title: string }): Chunk {
  return { kind: "book", text: "본문", ...over } as unknown as Chunk;
}

const chunks: Chunk[] = [
  chunk({ id: "A", title: "존재와 시간", authors: ["마르틴 하이데거"], authorAliases: ["하이데거"], translators: ["김번역"], publisher: "예시출판사" }),
  chunk({ id: "B", title: "차이와 반복", aliases: ["Différence et Répétition"], authors: ["질 들뢰즈"] }),
  chunk({ id: "C", title: "Attention Is All You Need", aliases: ["트랜스포머"], authors: ["Vaswani"] }),
];
const index = buildLookupIndex(chunks);

describe("lookup 색인", () => {
  it("제목·별칭·저자·저자 별칭을 색인한다", () => {
    const fields = index.names.filter((n) => n.chunkId === "A").map((n) => n.field);
    expect(fields.filter((f) => f === "title")).toHaveLength(1);
    expect(fields.filter((f) => f === "author")).toHaveLength(2);
  });

  it("역자와 출판사는 색인하지 않는다", () => {
    expect(lookupScores("김번역 예시출판사", index, DEFAULT_LOOKUP).every((s) => s.score === 0)).toBe(true);
  });

  it("authors가 없어도(undefined) 죽지 않는다", () => {
    const idx = buildLookupIndex([chunk({ id: "X", title: "제목만 있는 책" })]);
    expect(lookupBook("제목만 있는 책", idx).found).toBe(true);
  });

  it("빈 자료·빈 질문·이상한 입력은 없다로 판정한다", () => {
    expect(lookupBook("무엇이든", buildLookupIndex([])).found).toBe(false);
    expect(lookupBook("", index).found).toBe(false);
    expect(lookupBook("   ", index).found).toBe(false);
    expect(lookupBook(undefined as unknown as string, index).found).toBe(false);
  });

  it("아주 긴 입력도 처리한다", () => {
    const long = "존재와 시간 ".repeat(20000);
    expect(() => lookupBook(long, index)).not.toThrow();
  });
});

describe("lookup 판정", () => {
  it("제목을 그대로 쓰면 있다", () => {
    const r = lookupBook("존재와 시간 있어?", index);
    expect(r.found).toBe(true);
    expect(r.best?.id).toBe("A");
  });

  it("띄어쓰기가 달라도 찾는다", () => {
    expect(lookupBook("존재와시간 있어?", index).best?.id).toBe("A");
    expect(lookupBook("존재와시간 있어?", index).found).toBe(true);
  });

  it("원제와 통칭(별칭)으로 찾는다", () => {
    expect(lookupBook("Différence et Répétition", index).best?.id).toBe("B");
    expect(lookupBook("트랜스포머 논문", index).best?.id).toBe("C");
  });

  it("제목 점수와 저자 점수를 따로 낸다", () => {
    const [top] = lookupScores("하이데거", index);
    expect(top.id).toBe("A");
    expect(top.titleScore).toBe(0);
    expect(top.authorScore).toBe(1);
  });

  it("종합 점수는 제목 가중치로 섞인다", () => {
    const [top] = lookupScores("존재와 시간", index, { title: 0.7, threshold: 0.65 });
    expect(top.score).toBeCloseTo(0.7, 5);
  });

  it("서재에 없는 책은 없다", () => {
    expect(lookupBook("『파친코』 있어?", index).found).toBe(false);
    expect(lookupBook("『존재와 무』 있어?", index).found).toBe(false);
  });

  it("기준 점수가 범위 밖이어도 안전하게 동작한다", () => {
    expect(lookupBook("존재와 시간", index, { title: 0.7, threshold: 5 }).found).toBe(false);
    expect(lookupBook("존재와 시간", index, { title: 0.7, threshold: -1 }).found).toBe(true);
  });

  it("같은 점수면 id 오름차순", () => {
    const idx = buildLookupIndex([chunk({ id: "Z", title: "같은 제목" }), chunk({ id: "M", title: "같은 제목" })]);
    expect(lookupScores("같은 제목", idx).map((s) => s.id)).toEqual(["M", "Z"]);
  });
});

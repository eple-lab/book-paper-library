import { describe, it, expect } from "vitest";
import { bm25Search, tokenize, MAX_QUERY_LENGTH } from "./bm25";
import type { SearchHit } from "../types";

type Doc = { id: string; section: string; text: string };

const docs: Doc[] = [
  { id: "BP-001", section: "1장", text: "바다 여행 이야기" },
  { id: "BP-002", section: "2장", text: "산 등반 기록" },
  { id: "BP-003", section: "3장", text: "바다 와 산 그리고 강" },
];

describe("bm25Search", () => {
  it("빈 chunks면 []를 반환한다", () => {
    expect(bm25Search("바다", [])).toEqual([]);
  });

  it("빈 문자열이나 공백만 있는 질의는 []를 반환한다", () => {
    expect(bm25Search("", docs)).toEqual([]);
    expect(bm25Search("   \t\n  ", docs)).toEqual([]);
    expect(bm25Search(" , . ! ", docs)).toEqual([]);
  });

  it("문자열이 아닌 질의는 []를 반환한다", () => {
    expect(bm25Search(123 as unknown as string, docs)).toEqual([]);
    expect(bm25Search(null as unknown as string, docs)).toEqual([]);
    expect(bm25Search(undefined as unknown as string, docs)).toEqual([]);
    expect(bm25Search({} as unknown as string, docs)).toEqual([]);
  });

  it("결과 항목은 id, section, score, method만 가지고 method는 bm25다", () => {
    const hits = bm25Search("바다", docs);
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) {
      expect(Object.keys(h).sort()).toEqual(["id", "method", "score", "section"]);
      expect(h.method).toBe("bm25");
      expect(typeof h.score).toBe("number");
      expect(h.score).toBeGreaterThan(0);
    }
    const first = hits.find((h) => h.id === "BP-001") as SearchHit;
    expect(first.section).toBe("1장");
  });

  it("점수가 같으면 id 오름차순으로 정렬한다", () => {
    const same: Doc[] = [
      { id: "BP-003", section: "s", text: "바다 이야기" },
      { id: "BP-001", section: "s", text: "바다 이야기" },
      { id: "BP-002", section: "s", text: "바다 이야기" },
    ];
    const hits = bm25Search("바다", same);
    expect(hits.map((h) => h.id)).toEqual(["BP-001", "BP-002", "BP-003"]);
    expect(hits[0].score).toBe(hits[1].score);
    expect(hits[1].score).toBe(hits[2].score);
  });

  it("질의가 2000자를 넘으면 앞 2000자만 쓴다", () => {
    const target: Doc[] = [
      { id: "BP-001", section: "s", text: "alpha beta" },
      { id: "BP-002", section: "s", text: "gamma delta" },
    ];
    // 2000자 안에 있는 키워드는 매칭된다
    const fillerAfter = "가 ".repeat(1000); // 2000자
    const inside = "alpha " + fillerAfter + " omega";
    expect(inside.length).toBeGreaterThan(MAX_QUERY_LENGTH);
    expect(bm25Search(inside, target).map((h) => h.id)).toEqual(["BP-001"]);

    // 2000자 뒤에 있는 키워드는 잘려서 매칭되지 않는다
    const fillerBefore = "가 ".repeat(1000); // 정확히 2000자
    const outside = fillerBefore + "alpha";
    expect(outside.length).toBeGreaterThan(MAX_QUERY_LENGTH);
    expect(bm25Search(outside, target)).toEqual([]);
  });

  it("k로 결과 개수를 제한한다", () => {
    const many: Doc[] = Array.from({ length: 6 }, (_, i) => ({
      id: `BP-00${i + 1}`,
      section: "s",
      text: "바다 이야기 " + "가".repeat(i),
    }));
    expect(bm25Search("바다", many, 2)).toHaveLength(2);
    expect(bm25Search("바다", many, 0)).toEqual([]);
    expect(bm25Search("바다", many)).toHaveLength(5);
  });

  it("일치하는 단어가 없으면 []를 반환한다", () => {
    expect(bm25Search("우주선", docs)).toEqual([]);
  });

  it("특수문자가 섞인 질의도 예외 없이 처리한다", () => {
    expect(() => bm25Search("<script>alert('x')</script>", docs)).not.toThrow();
    expect(() => bm25Search("'; DROP TABLE chunks; --", docs)).not.toThrow();
    expect(() => bm25Search("\u0000￿\ud800", docs)).not.toThrow();
    expect(bm25Search("<script>", docs)).toEqual([]);
  });
});

describe("tokenize", () => {
  it("공백과 문장부호 기준으로 나눈다", () => {
    expect(tokenize("마음이, 지쳤을 때!")).toEqual(["마음이", "지쳤을", "때"]);
  });

  it("소문자로 바꾼다", () => {
    expect(tokenize("Hello WORLD")).toEqual(["hello", "world"]);
  });

  it("문자열이 아니면 []를 반환한다", () => {
    expect(tokenize(undefined as unknown as string)).toEqual([]);
  });
});

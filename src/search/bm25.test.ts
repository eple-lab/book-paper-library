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
  it("공백과 문장부호 기준으로 나누고 한글은 글자 두 개씩 자른다", () => {
    expect(tokenize("마음이, 지쳤을 때!")).toEqual(["마음", "음이", "지쳤", "쳤을", "때"]);
  });

  it("한글 두 글자 단어는 토큰 하나, 세 글자 이상은 겹쳐 자른다", () => {
    expect(tokenize("시간")).toEqual(["시간"]);
    expect(tokenize("존재와")).toEqual(["존재", "재와"]);
    expect(tokenize("차이와반복")).toEqual(["차이", "이와", "와반", "반복"]);
  });

  it("한 글자 한글 단어는 한 글자 토큰", () => {
    expect(tokenize("책 한 권")).toEqual(["책", "한", "권"]);
  });

  it("조사만 다른 활용형이 같은 토큰을 공유한다", () => {
    const a = tokenize("존재와 시간을");
    const b = tokenize("존재를 시간이");
    expect(a).toContain("존재");
    expect(b).toContain("존재");
    expect(a).toContain("시간");
    expect(b).toContain("시간");
  });

  it("영어·숫자는 단어 단위로 두고 소문자로 바꾼다", () => {
    expect(tokenize("Hello WORLD")).toEqual(["hello", "world"]);
    expect(tokenize("BM25 RAG 2020")).toEqual(["bm25", "rag", "2020"]);
  });

  it("영어·숫자와 한글이 붙어 있으면 나누고, 뒤에 붙은 한 글자 조사는 버린다", () => {
    expect(tokenize("AI가")).toEqual(["ai"]);
    expect(tokenize("BM25와벡터")).toEqual(["bm25", "와벡", "벡터"]);
    expect(tokenize("GPT검색")).toEqual(["gpt", "검색"]);
  });

  it("특수문자와 이모지는 구분자로 취급한다", () => {
    expect(tokenize("[책]★추천!! (논문)")).toEqual(["책", "추천", "논문"]);
    expect(tokenize("a_b-c")).toEqual(["a", "b", "c"]);
    expect(tokenize("😀 책 😀")).toEqual(["책"]);
  });

  it("빈 문자열·공백·부호만 있으면 []", () => {
    expect(tokenize("")).toEqual([]);
    expect(tokenize("   \n\t ")).toEqual([]);
    expect(tokenize("!?,.…")).toEqual([]);
  });

  it("문자열이 아니면 []를 반환한다", () => {
    expect(tokenize(undefined as unknown as string)).toEqual([]);
    expect(tokenize(null as unknown as string)).toEqual([]);
    expect(tokenize(123 as unknown as string)).toEqual([]);
  });

  it("아주 긴 입력도 토큰 수가 글자 수를 넘지 않는다", () => {
    const long = "가나다라마바사".repeat(1000);
    const t = tokenize(long);
    expect(t.length).toBe(long.length - 1);
  });
});

describe("bm25Search 한국어 활용형", () => {
  const korean: Doc[] = [
    { id: "K-1", section: "소개", text: "존재와 시간은 존재의 의미를 묻는 책이다" },
    { id: "K-2", section: "소개", text: "바다를 건너는 여행 이야기" },
  ];
  it("조사가 달라도 같은 말로 찾는다", () => {
    expect(bm25Search("존재를 묻는", korean, 2)[0]?.id).toBe("K-1");
    expect(bm25Search("바다가", korean, 2)[0]?.id).toBe("K-2");
  });
});

import { describe, it, expect } from "vitest";
import { cosine, vectorSearch } from "./cosine";

describe("cosine", () => {
  it("같은 벡터는 1이다", () => {
    expect(cosine([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 10);
  });

  it("직교하는 벡터는 0이다", () => {
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0, 10);
  });

  it("반대 방향 벡터는 -1이다", () => {
    expect(cosine([1, 0], [-1, 0])).toBeCloseTo(-1, 10);
  });

  it("길이가 다르면 0이다", () => {
    expect(cosine([1, 2], [1, 2, 3])).toBe(0);
  });

  it("빈 벡터는 0이다", () => {
    expect(cosine([], [])).toBe(0);
  });

  it("영벡터가 있으면 0이다", () => {
    expect(cosine([0, 0], [1, 1])).toBe(0);
    expect(cosine([1, 1], [0, 0])).toBe(0);
  });

  it("NaN이 들어 있으면 0이다", () => {
    expect(cosine([NaN, 1], [1, 1])).toBe(0);
    expect(cosine([1, 1], [Number.NaN, 1])).toBe(0);
  });

  it("배열이 아니면 0이다", () => {
    expect(cosine(null as unknown as number[], [1])).toBe(0);
  });
});

describe("vectorSearch", () => {
  const chunks = [
    { id: "BP-001", section: "1장" },
    { id: "BP-002", section: "2장" },
    { id: "BP-003", section: "3장" },
  ];

  it("유사도가 높은 순으로 정렬하고 method는 vector다", () => {
    const vectors = {
      "BP-001": [0, 1], // 0
      "BP-002": [1, 1], // ~0.707
      "BP-003": [1, 0], // 1
    };
    const hits = vectorSearch([1, 0], vectors, chunks);
    expect(hits.map((h) => h.id)).toEqual(["BP-003", "BP-002", "BP-001"]);
    expect(hits[0].score).toBeCloseTo(1, 10);
    expect(hits[1].score).toBeCloseTo(Math.SQRT1_2, 10);
    for (const h of hits) {
      expect(h.method).toBe("vector");
      expect(Object.keys(h).sort()).toEqual(["id", "method", "score", "section"]);
    }
  });

  it("벡터가 없는 chunk는 건너뛴다", () => {
    const vectors = { "BP-001": [1, 0] };
    const hits = vectorSearch([1, 0], vectors, chunks);
    expect(hits.map((h) => h.id)).toEqual(["BP-001"]);
  });

  it("vectors가 빈 객체면 []를 반환한다", () => {
    expect(vectorSearch([1, 0], {}, chunks)).toEqual([]);
  });

  it("queryVec이 비었으면 []를 반환한다", () => {
    expect(vectorSearch([], { "BP-001": [1, 0] }, chunks)).toEqual([]);
  });

  it("chunks가 비었으면 []를 반환한다", () => {
    expect(vectorSearch([1, 0], { "BP-001": [1, 0] }, [])).toEqual([]);
  });

  it("점수가 같으면 id 오름차순으로 정렬한다", () => {
    const vectors = {
      "BP-002": [1, 0],
      "BP-001": [1, 0],
      "BP-003": [1, 0],
    };
    const hits = vectorSearch([1, 0], vectors, [
      { id: "BP-002", section: "s" },
      { id: "BP-003", section: "s" },
      { id: "BP-001", section: "s" },
    ]);
    expect(hits.map((h) => h.id)).toEqual(["BP-001", "BP-002", "BP-003"]);
  });

  it("k로 결과 개수를 제한한다", () => {
    const vectors = { "BP-001": [1, 0], "BP-002": [1, 1], "BP-003": [0, 1] };
    expect(vectorSearch([1, 0], vectors, chunks, 1)).toHaveLength(1);
  });
});

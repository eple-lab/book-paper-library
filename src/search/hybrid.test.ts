import { describe, it, expect } from "vitest";
import { hybridSearch } from "./hybrid";
import type { Chunk } from "../types";

const chunks: Chunk[] = [
  { id: "BP-001", kind: "book", title: "t", authors: ["테스트 저자"], url: "u", section: "1장", text: "바다 여행 이야기" },
  { id: "BP-002", kind: "paper", title: "t", authors: ["테스트 저자"], url: "u", section: "2장", text: "산 등반 기록" },
];

// 질의 "바다": BM25는 BP-001만 매칭된다.
// 벡터: 질의 [1,0]과 BP-002가 더 가깝다.
const queryVec = [1, 0];
const vectors = {
  "BP-001": [0, 1],
  "BP-002": [1, 0],
};

describe("hybridSearch", () => {
  it("queryVec이 없으면 safeMode이고 bm25 결과만 쓴다", () => {
    const r = hybridSearch("바다", chunks);
    expect(r.safeMode).toBe(true);
    expect(r.hits.length).toBeGreaterThan(0);
    for (const h of r.hits) expect(h.method).toBe("bm25");
    expect(r.hits.map((h) => h.id)).toEqual(["BP-001"]);
  });

  it("queryVec이 null이어도 safeMode이고 bm25만 쓴다", () => {
    const r = hybridSearch("바다", chunks, { queryVec: null, vectors });
    expect(r.safeMode).toBe(true);
    for (const h of r.hits) expect(h.method).toBe("bm25");
  });

  it("vectors가 빈 객체면 safeMode이다", () => {
    const r = hybridSearch("바다", chunks, { queryVec, vectors: {} });
    expect(r.safeMode).toBe(true);
    for (const h of r.hits) expect(h.method).toBe("bm25");
  });

  it("벡터가 있으면 safeMode가 아니고 점수는 0~1 사이다", () => {
    const r = hybridSearch("바다", chunks, { queryVec, vectors, vectorWeight: 0.5 });
    expect(r.safeMode).toBe(false);
    expect(r.hits.length).toBeGreaterThan(0);
    for (const h of r.hits) {
      expect(h.score).toBeGreaterThanOrEqual(0);
      expect(h.score).toBeLessThanOrEqual(1);
    }
  });

  it("vectorWeight 1이면 코사인이 가장 높은 chunk가 먼저 온다", () => {
    const r = hybridSearch("바다", chunks, { queryVec, vectors, vectorWeight: 1 });
    expect(r.safeMode).toBe(false);
    expect(r.hits[0].id).toBe("BP-002");
  });

  it("vectorWeight 0이면 BM25 점수가 가장 높은 chunk가 먼저 온다", () => {
    const r = hybridSearch("바다", chunks, { queryVec, vectors, vectorWeight: 0 });
    expect(r.safeMode).toBe(false);
    expect(r.hits[0].id).toBe("BP-001");
  });

  it("chunks가 비었으면 hits는 []다", () => {
    const r = hybridSearch("바다", []);
    expect(r.hits).toEqual([]);
    const r2 = hybridSearch("바다", [], { queryVec, vectors });
    expect(r2.hits).toEqual([]);
  });
});

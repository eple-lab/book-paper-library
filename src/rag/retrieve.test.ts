import { describe, expect, it } from "vitest";
import { REFUSAL_CONFIG } from "../refusal/config";
import type { Chunk } from "../types";
import { retrieve } from "./retrieve";

const chunks: Chunk[] = [
  { id: "BP-001", kind: "book", title: "A", authors: ["테스트 저자"], url: "https://example.com/a", section: "마음 휴식", text: "지친 마음 쉬기" },
  { id: "BP-002", kind: "book", title: "B", authors: ["테스트 저자"], url: "https://example.com/b", section: "우주 시간", text: "시간 구조" },
];
const vectors = { "BP-001": [1, 0], "BP-002": [0, 1] };

describe("retrieve: 거절 판정용 점수(거절 여부는 decideLayer가 정한다)", () => {
  it("거절 기준 상수는 설정 모듈 한 곳에만 있다", () => {
    expect(REFUSAL_CONFIG.cosineThreshold).toBe(0.45);
  });

  it("벡터 모드의 topScore는 코사인 1순위 점수다", () => {
    const r = retrieve("마음", chunks, { queryVec: [1, 0], vectors });
    expect(r.safeMode).toBe(false);
    expect(r.topScore).toBeCloseTo(1, 5);
    expect(retrieve("x", chunks, { queryVec: [0.5, 0.5], vectors }).topScore).toBeCloseTo(0.7071, 3);
  });

  it("안전 모드의 topScore는 BM25 1순위 점수다", () => {
    const hit = retrieve("마음", chunks);
    expect(hit.safeMode).toBe(true);
    expect(hit.topScore).toBeGreaterThan(0);
  });

  it("검색 결과가 없으면 topScore는 null이다", () => {
    expect(retrieve("전혀없는단어", chunks).topScore).toBeNull();
  });

  it("빈 자료여도 던지지 않는다", () => {
    const r = retrieve("마음", []);
    expect(r).toMatchObject({ hits: [], chunks: [], topScore: null, lookup: { found: false, bestId: null } });
  });
});

describe("retrieve: 제목 색인(#41) 예외", () => {
  const library: Chunk[] = [
    { id: "BP-101", kind: "book", title: "존재와 시간", authors: ["마르틴 하이데거"], url: "https://example.com/1", section: "존재와 시간", text: "철학" },
    { id: "BP-102", kind: "book", title: "차이와 반복", authors: ["질 들뢰즈"], url: "https://example.com/2", section: "차이와 반복", text: "철학" },
    { id: "BP-103", kind: "book", title: "우주 이야기", authors: ["가나다"], url: "https://example.com/3", section: "우주", text: "시간 구조 이야기 시간" },
  ];

  it("제목이 질문에 있으면 그 책을 1순위로 올리고 method는 title이다", () => {
    const r = retrieve("우주 시간 존재와시간 있어?", library);
    expect(r.lookup).toEqual({ found: true, bestId: "BP-101" });
    expect(r.hits[0]).toMatchObject({ id: "BP-101", method: "title" });
    expect(r.chunks[0].id).toBe("BP-101");
    expect(r.hits.filter((h) => h.id === "BP-101")).toHaveLength(1);
    expect(r.hits.length).toBeLessThanOrEqual(3);
  });

  it("점수가 낮아도 제목이 있으면 found다(③을 건너뛰는 근거)", () => {
    expect(retrieve("존재와 시간", library).lookup.found).toBe(true);
  });

  it("제목이 없으면 found가 아니고 순위를 바꾸지 않는다", () => {
    const r = retrieve("파친코 있어?", library);
    expect(r.lookup).toEqual({ found: false, bestId: null });
    expect(r.hits.every((h) => h.method !== "title")).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { COSINE_REFUSAL_THRESHOLD } from "../embedding/config";
import type { Chunk } from "../types";
import { retrieve } from "./retrieve";

const chunks: Chunk[] = [
  { id: "BP-001", kind: "book", title: "A", authors: ["테스트 저자"], url: "https://example.com/a", section: "마음 휴식", text: "지친 마음 쉬기" },
  { id: "BP-002", kind: "book", title: "B", authors: ["테스트 저자"], url: "https://example.com/b", section: "우주 시간", text: "시간 구조" },
];
const vectors = { "BP-001": [1, 0], "BP-002": [0, 1] };

describe("retrieve 거절 기준", () => {
  it("기준값은 0.55", () => {
    expect(COSINE_REFUSAL_THRESHOLD).toBe(0.55);
  });

  it("코사인 1순위가 기준 이상이면 거절하지 않는다", () => {
    const r = retrieve("마음", chunks, { queryVec: [1, 0], vectors });
    expect(r.safeMode).toBe(false);
    expect(r.weak).toBe(false);
  });

  it("코사인 1순위가 기준 미만이면 거절(weak)한다", () => {
    // [0.5, 0.5]는 두 청크와 코사인 약 0.707, 기준을 낮추면 통과 / 기준을 높이면 거절
    expect(retrieve("마음", chunks, { queryVec: [0.5, 0.5], vectors, cosineThreshold: 0.8 }).weak).toBe(true);
    expect(retrieve("마음", chunks, { queryVec: [0.5, 0.5], vectors, cosineThreshold: 0.7 }).weak).toBe(false);
  });

  it("기준값은 점수가 정확히 같으면 거절하지 않는다 (미만만 거절)", () => {
    expect(retrieve("x", chunks, { queryVec: [1, 0], vectors, cosineThreshold: 1 }).weak).toBe(false);
  });

  it("벡터가 없으면 안전 모드로 BM25 근거를 본다", () => {
    const hit = retrieve("마음", chunks);
    expect(hit.safeMode).toBe(true);
    expect(hit.weak).toBe(false);
    const none = retrieve("전혀없는단어", chunks);
    expect(none.safeMode).toBe(true);
    expect(none.weak).toBe(true);
  });
});

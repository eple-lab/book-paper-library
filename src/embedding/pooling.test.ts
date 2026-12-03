import { describe, it, expect } from "vitest";
import { meanPoolNormalize } from "./pooling";

const norm = (v: number[]) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));

describe("meanPoolNormalize", () => {
  it("마스크가 0인 패딩 토큰은 평균에서 제외하고 길이 1로 정규화한다", () => {
    const out = meanPoolNormalize([1, 0, 3, 0, 100, 100], [1, 3, 2], [1, 1, 0]);
    expect(out).toHaveLength(1);
    expect(out[0][0]).toBeCloseTo(1, 6);
    expect(out[0][1]).toBeCloseTo(0, 6);
  });

  it("배치 2개를 각자 다른 마스크로 독립 처리한다", () => {
    // batch 0: 토큰 [1,0], [0,1] 중 첫 토큰만 사용 → [1,0]
    // batch 1: 토큰 [0,2], [0,4] 모두 사용 → 평균 [0,3] → 정규화 [0,1]
    const hidden = [1, 0, 0, 1, 0, 2, 0, 4];
    const out = meanPoolNormalize(hidden, [2, 2, 2], [1, 0, 1, 1]);
    expect(out).toHaveLength(2);
    expect(out[0][0]).toBeCloseTo(1, 6);
    expect(out[0][1]).toBeCloseTo(0, 6);
    expect(out[1][0]).toBeCloseTo(0, 6);
    expect(out[1][1]).toBeCloseTo(1, 6);
  });

  it("마스크를 BigInt64Array로 줘도 같은 결과를 낸다", () => {
    const hidden = [1, 0, 3, 0, 100, 100];
    const mask = BigInt64Array.from([1n, 1n, 0n]);
    const out = meanPoolNormalize(hidden, [1, 3, 2], mask);
    expect(out[0][0]).toBeCloseTo(1, 6);
    expect(out[0][1]).toBeCloseTo(0, 6);
  });

  it("결과 벡터의 L2 norm은 모두 1이다", () => {
    const hidden = [0.3, -2, 5, 1.5, -0.7, 4, 2, 2, 9, -3, 0.1, 0.2];
    const out = meanPoolNormalize(hidden, [2, 3, 2], [1, 1, 1, 1, 0, 0]);
    for (const v of out) expect(norm(v)).toBeCloseTo(1, 6);
  });

  it("마스크가 전부 0이면 영벡터를 반환하고 NaN이 없다", () => {
    const out = meanPoolNormalize([1, 2, 3, 4], [1, 2, 2], [0, 0]);
    expect(out).toEqual([[0, 0]]);
    expect(out[0].some(Number.isNaN)).toBe(false);
  });

  it("hidden이 전부 0이면 영벡터를 반환한다", () => {
    const out = meanPoolNormalize([0, 0, 0, 0], [1, 2, 2], [1, 1]);
    expect(out).toEqual([[0, 0]]);
  });

  it("dims 길이가 3이 아니면 throw한다", () => {
    expect(() => meanPoolNormalize([1, 2], [1, 2], [1, 1])).toThrow();
    expect(() => meanPoolNormalize([1, 2], [1, 1, 1, 2], [1])).toThrow();
  });

  it("dims에 음수나 정수가 아닌 값이 있으면 throw한다", () => {
    expect(() => meanPoolNormalize([], [-1, 1, 0], [])).toThrow();
    expect(() => meanPoolNormalize([1, 2], [1, 1.5, 2], [1])).toThrow();
  });

  it("hidden 길이가 dims와 맞지 않으면 throw한다", () => {
    expect(() => meanPoolNormalize([1, 0, 3], [1, 3, 2], [1, 1, 0])).toThrow();
  });

  it("mask 길이가 dims와 맞지 않으면 throw한다", () => {
    expect(() => meanPoolNormalize([1, 0, 3, 0, 100, 100], [1, 3, 2], [1, 1])).toThrow();
  });

  it("batch가 0이면 빈 배열을 반환한다", () => {
    expect(meanPoolNormalize([], [0, 3, 2], [])).toEqual([]);
  });
});

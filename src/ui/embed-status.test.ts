import { describe, expect, it } from "vitest";
import { preloadLabel } from "./embed-status";

describe("preloadLabel", () => {
  it("내려받는 중이면 퍼센트로 보여 준다", () => {
    expect(preloadLabel({ phase: "download", loaded: 93 * 1048576, total: 186 * 1048576, cached: false })).toBe(
      "임베딩 받는 중 50%",
    );
  });
  it("전체 크기를 모르면 퍼센트 없이 보여 준다", () => {
    expect(preloadLabel({ phase: "download", loaded: 10, total: 0, cached: false })).toBe("임베딩 받는 중");
  });
  it("받은 양이 전체보다 커도 100%를 넘지 않는다", () => {
    expect(preloadLabel({ phase: "download", loaded: 300, total: 200, cached: false })).toBe("임베딩 받는 중 100%");
  });
  it("캐시에 있으면 캐시에서 불러온다고 보여 준다", () => {
    expect(preloadLabel({ phase: "download", loaded: 1, total: 2, cached: true })).toBe("임베딩: 캐시에서 불러오는 중");
  });
  it("준비 단계", () => {
    expect(preloadLabel({ phase: "load" })).toBe("임베딩 준비 중");
  });
});

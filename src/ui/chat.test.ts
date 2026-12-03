import { describe, it, expect } from "vitest";
import { formatProgress } from "./chat";

describe("formatProgress", () => {
  it("캐시에서 읽는 중이면 캐시 문구를 보여 준다", () => {
    expect(formatProgress({ phase: "download", cached: true })).toContain("캐시");
  });

  it("내려받기 진행률은 MB 단위로 loaded와 total을 보여 준다", () => {
    const text = formatProgress({ phase: "download", loaded: 52428800, total: 209715200 });
    expect(text).toContain("MB");
    expect(text).toContain("50MB");
    expect(text).toContain("200MB");
  });

  it("total이 없으면 내려받는 중 문구만 보여 준다", () => {
    expect(formatProgress({ phase: "download" })).toContain("내려받는 중");
  });

  it("load 단계는 준비 문구다", () => {
    expect(formatProgress({ phase: "load" })).toContain("준비");
  });

  it("run 단계는 임베딩 계산 문구다", () => {
    expect(formatProgress({ phase: "run" })).toContain("임베딩 계산");
  });
});

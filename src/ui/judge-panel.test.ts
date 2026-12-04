import { describe, expect, it } from "vitest";
import { JUDGE_FAILED_BADGE, judgeSummary, moreView, shouldOpenMore } from "./judge-panel";

describe("판정 패널 표시", () => {
  it("판정 실패 배지는 한국어 글자이고 영문 식별자를 쓰지 않는다", () => {
    expect(JUDGE_FAILED_BADGE).toBe("판정 실패");
    expect(JUDGE_FAILED_BADGE).not.toMatch(/judgeError/);
  });
  it("실패하면 처음부터 펼치고, 성공이면 기본 접힘", () => {
    expect(shouldOpenMore(true)).toBe(true);
    expect(shouldOpenMore(false)).toBe(false);
  });
  it("접힘 상태에 따라 글자와 aria-expanded가 같이 바뀐다", () => {
    expect(moreView(false)).toEqual({ label: "자세히 ▾", expanded: "false" });
    expect(moreView(true)).toEqual({ label: "자세히 ▴", expanded: "true" });
  });
  it("판정 실패 요약에는 이유가 들어간다", () => {
    expect(judgeSummary({ rating: null, judge: null, judgeError: "판정 결과를 읽지 못했어요." })).toBe(
      "내 평가: 평가 없음 / 판정: 판정 실패 (판정 결과를 읽지 못했어요.)",
    );
  });
});

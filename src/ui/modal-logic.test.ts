import { describe, expect, it } from "vitest";
import { isBackdropClick, isCloseKey, isTabCandidate, nextFocusIndex, pickOpener } from "./modal-logic";

describe("팝업 결정 로직", () => {
  it("Esc만 닫는 키다", () => {
    expect(isCloseKey("Escape")).toBe(true);
    expect(isCloseKey("Esc")).toBe(true);
    expect(isCloseKey("Enter")).toBe(false);
    expect(isCloseKey("Tab")).toBe(false);
    expect(isCloseKey("")).toBe(false);
  });
  it("배경을 직접 눌렀을 때만 바깥 클릭이다", () => {
    const bg = {};
    expect(isBackdropClick(bg, bg)).toBe(true);
    expect(isBackdropClick({}, bg)).toBe(false);
    expect(isBackdropClick(null, bg)).toBe(false);
    expect(isBackdropClick(undefined, undefined)).toBe(false);
  });
  it("Tab은 끝에서 처음으로, Shift+Tab은 처음에서 끝으로 돈다", () => {
    expect(nextFocusIndex(3, 0, false)).toBe(1);
    expect(nextFocusIndex(3, 2, false)).toBe(0);
    expect(nextFocusIndex(3, 0, true)).toBe(2);
    expect(nextFocusIndex(3, 2, true)).toBe(1);
    expect(nextFocusIndex(1, 0, false)).toBe(0);
    expect(nextFocusIndex(1, 0, true)).toBe(0);
  });
  it("팝업 밖에 포커스가 있으면 안으로 끌어온다", () => {
    expect(nextFocusIndex(3, -1, false)).toBe(0);
    expect(nextFocusIndex(3, -1, true)).toBe(2);
    expect(nextFocusIndex(3, 9, false)).toBe(0);
  });
  it("포커스 가능한 요소가 없으면 null", () => {
    expect(nextFocusIndex(0, -1, false)).toBeNull();
    expect(nextFocusIndex(-1, 0, true)).toBeNull();
    expect(nextFocusIndex(Number.NaN, 0, true)).toBeNull();
  });
  it("처음 연 버튼을 기억한다", () => {
    expect(pickOpener(null, "A")).toBe("A");
    expect(pickOpener("A", "B")).toBe("A");
    expect(pickOpener(null, null)).toBeNull();
  });
});

describe("Tab 후보 판단", () => {
  const f = (o: Partial<{ rendered: boolean; inClosedDetails: boolean; isOwnSummary: boolean }>) => ({
    rendered: true,
    inClosedDetails: false,
    isOwnSummary: false,
    ...o,
  });
  it("그려지는 보통 요소는 후보", () => {
    expect(isTabCandidate(f({}))).toBe(true);
  });
  it("그려지지 않는 요소는 제외", () => {
    expect(isTabCandidate(f({ rendered: false }))).toBe(false);
  });
  it("닫힌 details 안의 요소는 제외(rect가 있어도)", () => {
    expect(isTabCandidate(f({ inClosedDetails: true }))).toBe(false);
  });
  it("닫힌 details의 summary 자체는 후보로 남긴다", () => {
    expect(isTabCandidate(f({ inClosedDetails: true, isOwnSummary: true }))).toBe(true);
  });
  it("열린 details 안 요소는 후보(닫힌 조상이 없으니 inClosedDetails=false)", () => {
    expect(isTabCandidate(f({ inClosedDetails: false }))).toBe(true);
  });
  it("후보만 세어 래핑한다: 끝 → 처음, 처음 → 끝", () => {
    // 후보 [✕, 입력들..., summary]이고 닫힌 details 안 요소가 3개 섞여 있었다면 후보 수는 그 3개를 뺀 값
    const all = [
      f({}), // ✕
      f({}), // 엔진 select
      f({}), // 연결 확인
      f({ inClosedDetails: true, isOwnSummary: true }), // 개발자용 summary
      f({ inClosedDetails: true }), // eval-mode
      f({ inClosedDetails: true }), // eval-run-btn
    ];
    const count = all.filter(isTabCandidate).length;
    expect(count).toBe(4);
    expect(nextFocusIndex(count, count - 1, false)).toBe(0); // summary에서 Tab → ✕
    expect(nextFocusIndex(count, 0, true)).toBe(count - 1); // ✕에서 Shift+Tab → summary
  });
});

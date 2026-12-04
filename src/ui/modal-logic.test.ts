import { describe, expect, it } from "vitest";
import { isBackdropClick, isCloseKey, nextFocusIndex, pickOpener } from "./modal-logic";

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

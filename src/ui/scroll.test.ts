import { describe, expect, it, vi } from "vitest";
import { createBottomFollower, isNearBottom } from "./scroll";

describe("isNearBottom", () => {
  it("맨 아래면 true", () => {
    expect(isNearBottom(1000, 950, 1950)).toBe(true);
  });
  it("여유(80px) 안쪽이면 true", () => {
    expect(isNearBottom(930, 950, 1950)).toBe(true);
  });
  it("위로 올려 읽는 중이면 false", () => {
    expect(isNearBottom(500, 950, 1950)).toBe(false);
  });
});

describe("createBottomFollower", () => {
  // jsdom 없이 쓰는 가짜 창: 스크롤 위치·높이와 scroll 이벤트만 흉내 낸다.
  function setup() {
    const scrollTo = vi.fn();
    let onScroll: () => void = () => {};
    const win = {
      scrollY: 1100,
      innerHeight: 900,
      document: { documentElement: { scrollHeight: 2000 } },
      scrollTo,
      addEventListener: (_t: string, fn: () => void) => {
        onScroll = fn;
      },
    };
    const setY = (y: number) => {
      win.scrollY = y;
      onScroll();
    };
    const f = createBottomFollower({} as HTMLElement, win as unknown as Window);
    return { f, scrollTo, setY };
  }

  it("맨 아래에 있으면 내용이 자랄 때 따라간다", () => {
    const { f, scrollTo } = setup();
    f.update();
    expect(scrollTo).toHaveBeenCalledWith({ top: 2000 });
  });

  it("위로 올려 읽는 중이면 끌어내리지 않는다", () => {
    const { f, scrollTo, setY } = setup();
    setY(300);
    f.update();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("새 질문(pin)은 읽는 중이어도 맨 아래로 간다", () => {
    const { f, scrollTo, setY } = setup();
    setY(300);
    f.pin();
    expect(scrollTo).toHaveBeenCalledWith({ top: 2000 });
  });
});

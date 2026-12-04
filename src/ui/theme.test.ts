import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, THEME_KEY, loadTheme, nextTheme, parseTheme, saveTheme, themeButtonText } from "./theme";

const fake = (init?: string) => {
  const m = new Map<string, string>();
  if (init !== undefined) m.set(THEME_KEY, init);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("theme", () => {
  it("기본은 어둡게", () => {
    expect(DEFAULT_THEME).toBe("dark");
    expect(loadTheme(null)).toBe("dark");
    expect(loadTheme(fake())).toBe("dark");
  });
  it("저장된 값을 읽고, 이상한 값은 기본으로", () => {
    expect(loadTheme(fake("light"))).toBe("light");
    expect(loadTheme(fake("dark"))).toBe("dark");
    expect(loadTheme(fake("<script>"))).toBe("dark");
    expect(parseTheme(42)).toBeNull();
    expect(parseTheme(null)).toBeNull();
  });
  it("저장소가 예외를 던져도 죽지 않는다", () => {
    const bad = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(loadTheme(bad)).toBe("dark");
    expect(() => saveTheme(bad, "light")).not.toThrow();
    expect(() => saveTheme(null, "light")).not.toThrow();
  });
  it("전환과 저장", () => {
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
    const s = fake();
    saveTheme(s, "light");
    expect(s.m.get(THEME_KEY)).toBe("light");
    expect([...s.m.keys()]).toEqual([THEME_KEY]); // 테마 하나만 저장한다
  });
  it("버튼 글자", () => {
    expect(themeButtonText("dark")).toBe("☾");
    expect(themeButtonText("light")).toBe("☀");
  });
});

/** 어두운/밝은 테마. 선택은 이 탭 안(sessionStorage)에서만 유지한다. 키·주소 같은 값은 저장하지 않는다. */
export type Theme = "dark" | "light";

export const THEME_KEY = "bpl-theme";
export const DEFAULT_THEME: Theme = "dark";

export function parseTheme(raw: unknown): Theme | null {
  return raw === "dark" || raw === "light" ? raw : null;
}

export function nextTheme(t: Theme): Theme {
  return t === "dark" ? "light" : "dark";
}

/** 저장된 값이 없거나 잘못됐거나 저장소를 못 읽으면 기본(어둡게). */
export function loadTheme(storage: Pick<Storage, "getItem"> | null): Theme {
  try {
    return parseTheme(storage?.getItem(THEME_KEY)) ?? DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(storage: Pick<Storage, "setItem"> | null, t: Theme): void {
  try {
    storage?.setItem(THEME_KEY, t);
  } catch {
    // 저장소를 못 써도 화면 전환은 그대로 된다.
  }
}

/** 버튼 글자: 지금 어두우면 밝게로 바꾸는 해(☀), 밝으면 달(☾). */
export function themeButtonText(t: Theme): string {
  return t === "dark" ? "☾" : "☀";
}

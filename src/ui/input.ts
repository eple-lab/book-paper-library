export const MAX_INPUT = 1000;

export type InputCheck =
  | { ok: true; text: string; truncated: boolean }
  | { ok: false; reason: "empty" | "invalid" };

/**
 * 사용자 입력 검사. 빈 값·공백만·문자열이 아닌 값은 거절하고, 아주 긴 입력은 MAX_INPUT자로 자른다.
 * 제어 문자(탭·줄바꿈 제외)는 공백으로 바꾼다. HTML은 해석하지 않으므로 <, >, & 는 그대로 둔다.
 */
export function checkQuestion(raw: unknown, max: number = MAX_INPUT): InputCheck {
  if (typeof raw !== "string") return { ok: false, reason: "invalid" };
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim();
  if (cleaned.length === 0) return { ok: false, reason: "empty" };
  if (cleaned.length > max) {
    // 서로게이트 쌍 중간에서 자르지 않는다.
    let cut = cleaned.slice(0, max);
    const last = cut.charCodeAt(cut.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
    return { ok: true, text: cut, truncated: true };
  }
  return { ok: true, text: cleaned, truncated: false };
}

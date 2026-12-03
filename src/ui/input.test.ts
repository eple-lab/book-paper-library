import { describe, it, expect } from "vitest";
import { checkQuestion, MAX_INPUT } from "./input";

describe("checkQuestion", () => {
  it("빈 문자열과 공백만 있는 입력은 empty", () => {
    expect(checkQuestion("")).toEqual({ ok: false, reason: "empty" });
    expect(checkQuestion("   \n\t ")).toEqual({ ok: false, reason: "empty" });
  });

  it("문자열이 아닌 값은 invalid", () => {
    for (const v of [null, undefined, 42, {}, []]) {
      expect(checkQuestion(v)).toEqual({ ok: false, reason: "invalid" });
    }
  });

  it("일반 한국어 입력은 trim 후 그대로 통과한다", () => {
    const r = checkQuestion("  올해 나온 논문 추천해 줘  \n");
    expect(r).toEqual({ ok: true, text: "올해 나온 논문 추천해 줘", truncated: false });
  });

  it("5000자 입력은 MAX_INPUT자로 잘리고 truncated true", () => {
    const r = checkQuestion("가".repeat(5000));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.text.length).toBe(1000);
    expect(r.text.length).toBe(MAX_INPUT);
    expect(r.truncated).toBe(true);
  });

  it("정확히 1000자는 잘리지 않는다", () => {
    const r = checkQuestion("가".repeat(1000));
    expect(r.ok && r.truncated).toBe(false);
  });

  it("1001자는 잘리고 truncated true", () => {
    const r = checkQuestion("가".repeat(1001));
    expect(r.ok && r.truncated).toBe(true);
    expect(r.ok && r.text.length).toBe(1000);
  });

  it("custom max 인자가 동작한다", () => {
    expect(checkQuestion("abcdef", 3)).toEqual({ ok: true, text: "abc", truncated: true });
    expect(checkQuestion("abc", 3)).toEqual({ ok: true, text: "abc", truncated: false });
  });

  it("HTML·따옴표·앰퍼샌드는 이스케이프 없이 그대로 둔다", () => {
    const s = `<script>alert(1)</script> & "q" '`;
    expect(checkQuestion(s)).toEqual({ ok: true, text: s, truncated: false });
  });

  it("제어 문자는 공백으로 바꾸고, 탭·줄바꿈은 유지한다", () => {
    expect(checkQuestion("a\u0000b\u0007c")).toEqual({ ok: true, text: "a b c", truncated: false });
    expect(checkQuestion("a\tb\nc")).toEqual({ ok: true, text: "a\tb\nc", truncated: false });
  });

  it("제어 문자만 있는 입력은 empty", () => {
    expect(checkQuestion("\u0000\u0007\u001f\u007f")).toEqual({ ok: false, reason: "empty" });
  });

  it("이모지(서로게이트 쌍)를 자를 때 잘린 높은 서로게이트를 남기지 않는다", () => {
    const r = checkQuestion("😀".repeat(600));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(1000);
    const last = r.text.charCodeAt(r.text.length - 1);
    expect(last < 0xd800 || last > 0xdbff).toBe(true);
  });

  it("홀수 위치에서 이모지 쌍이 걸치면 중간을 자르지 않는다", () => {
    // 앞의 'a' 1자 때문에 1000번째 코드 유닛이 쌍의 앞글자가 된다.
    const r = checkQuestion("a" + "😀".repeat(600));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.text.length).toBe(999);
    const last = r.text.charCodeAt(r.text.length - 1);
    expect(last < 0xd800 || last > 0xdbff).toBe(true);
  });

  it("20만자 입력도 던지지 않고 1000자로 잘린다", () => {
    let r: ReturnType<typeof checkQuestion> | undefined;
    expect(() => {
      r = checkQuestion("가".repeat(200000));
    }).not.toThrow();
    expect(r?.ok && r.text.length).toBe(1000);
    expect(r?.ok && r.truncated).toBe(true);
  });

  it("길이 검사 전에 앞뒤 공백을 제거한다", () => {
    const r = checkQuestion("  " + "a".repeat(1000) + "  ");
    expect(r.ok && r.truncated).toBe(false);
    expect(r.ok && r.text.length).toBe(1000);
  });
});

import { describe, expect, it } from "vitest";
import { FIXED_MESSAGES, REFUSAL_TAGS, buildReaskExamples, cleanTitle } from "./messages";

describe("고정 문구와 꼬리표", () => {
  it("A·B·C 문구는 비어 있지 않고 서로 다르다", () => {
    const v = Object.values(FIXED_MESSAGES);
    expect(v.every((s) => s.length > 0)).toBe(true);
    expect(new Set(v).size).toBe(3);
  });

  it("문구에 내부 표식이나 HTML이 없다", () => {
    for (const s of [...Object.values(FIXED_MESSAGES), ...Object.values(REFUSAL_TAGS)]) {
      expect(s).not.toMatch(/refusal/i);
      expect(s).not.toMatch(/[<>]/);
    }
  });

  it("④ 꼬리표는 '거절: 서재 범위 밖'", () => {
    expect(REFUSAL_TAGS.model).toBe("거절: 서재 범위 밖");
  });
});

describe("buildReaskExamples", () => {
  it("제목을 틀에 끼운다", () => {
    expect(buildReaskExamples(["마음"])).toEqual(["『마음』에 관해 궁금하면 '『마음』 소개해 줘'라고 물어보세요."]);
  });

  it("최대 2개, 같은 제목은 한 번만", () => {
    expect(buildReaskExamples(["마음", "마음", "희생양", "물리학"])).toHaveLength(2);
    expect(buildReaskExamples(["마음", "마음"])).toHaveLength(1);
  });

  it("빈 값·이상한 값은 건너뛴다", () => {
    expect(buildReaskExamples([])).toEqual([]);
    expect(buildReaskExamples(["", "   ", null, undefined, 3, {}])).toEqual([]);
    expect(buildReaskExamples(null as unknown as string[])).toEqual([]);
  });

  it("제목 속 따옴표·꺾쇠·제어 문자는 지우고 길이를 제한한다", () => {
    const [ex] = buildReaskExamples([`<b>"악성'제목"</b>\n\u0000`]);
    expect(ex).not.toMatch(/[<>"`\u0000\n]/);
    expect(cleanTitle("가".repeat(500)).length).toBe(60);
    expect(cleanTitle("『마음』")).toBe("마음");
  });

  it("LLM이 아닌 순수 함수라 같은 입력은 같은 출력", () => {
    expect(buildReaskExamples(["마음", "희생양"])).toEqual(buildReaskExamples(["마음", "희생양"]));
  });
});

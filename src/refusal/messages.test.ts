import { describe, expect, it } from "vitest";
import { FIXED_MESSAGES, MOOD_CHIP_LABEL, MOOD_NOTES, REFUSAL_TAGS, buildReaskExamples, cleanTitle } from "./messages";

describe("고정 문구와 꼬리표", () => {
  it("A·B·C·D 문구는 비어 있지 않고 서로 다르다", () => {
    const v = Object.values(FIXED_MESSAGES);
    expect(v.every((s) => s.length > 0)).toBe(true);
    expect(new Set(v).size).toBe(4);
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

describe("기분 추천 문구(FEAT-14)", () => {
  it("이름표는 서재지기 추천이고 종류별 안내가 있다", () => {
    expect(MOOD_CHIP_LABEL).toBe("서재지기 추천");
    expect(Object.keys(MOOD_NOTES).sort()).toEqual(["high", "low", "neutral"]);
    for (const note of Object.values(MOOD_NOTES)) {
      expect(note.trim().length).toBeGreaterThan(0);
      expect(note).not.toMatch(/[<>]/);
    }
  });

  it("효과를 약속하지 않는 중립 톤이고 고정 문구 C는 그대로다", () => {
    expect(MOOD_NOTES.low).toBe("서재에서 가장 가까운 책이에요.");
    for (const note of Object.values(MOOD_NOTES)) expect(note).not.toMatch(/치유|치료|괜찮아|위로가 될|반드시|꼭/);
    expect(MOOD_NOTES.neutral).toBe("기분 대신 읽고 싶은 주제나 책 이름을 알려 주세요.");
    expect(FIXED_MESSAGES.C).toBe("서재 범위에서 근거를 찾지 못했어요. 읽고 싶은 주제나 기분을 조금 더 구체적으로 말씀해 주세요.");
  });
});

describe("위기 표현 고정 문구 D (#64)", () => {
  it("확정 문구와 꼬리표 그대로이고 상담 번호를 넣지 않는다", () => {
    expect(FIXED_MESSAGES.D).toBe("오늘은 책을 읽을 기분이 아닌 것 같네요. 쉬어가셔도 괜찮아요. 지금 많이 힘드시다면 가까운 사람이나 전문 상담 기관에 이야기해 보세요.");
    expect(REFUSAL_TAGS.crisis).toBe("거절: 쉬어가기 안내");
    expect(FIXED_MESSAGES.D).not.toMatch(/\d{3,}/);
  });
});


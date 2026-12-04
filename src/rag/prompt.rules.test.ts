import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANSWER_EXAMPLES, SYSTEM_PROMPT } from "./prompt";

const chunks = JSON.parse(readFileSync("public/data/chunks.json", "utf8")) as { id: string; title: string }[];

describe("답변 규칙(외국 문자·표기·인사)", () => {
  it("한글로만 쓰는 규칙과 제목·id 표기 규칙이 들어 있다", () => {
    expect(SYSTEM_PROMPT).toContain("답변 문장은 한글로만 쓴다. 한자·일본어·러시아어 문자와 영어 문장은 쓰지 않는다.");
    expect(SYSTEM_PROMPT).toContain("책·논문 제목, 저자 이름, [BP-001] 같은 id는 자료에 적힌 표기 그대로 쓴다(영문 제목은 영문 그대로 둔다).");
    expect(SYSTEM_PROMPT).toContain("한국어로 짧고 읽기 쉽게 답한다.");
  });
  it("인사 가이드 한 줄이 들어 있다", () => {
    expect(SYSTEM_PROMPT).toContain(
      "인사나 가벼운 잡담에는 짧게 '안녕하세요, 책논서재 도우미입니다. 오늘은 어떤 책을 읽고 싶으세요?'처럼 답한다. 추천하지 않고 [REFUSAL]도 쓰지 않는다.",
    );
  });
  it("예시 2개가 프롬프트에 들어 있고 『마음』은 쓰지 않는다", () => {
    expect(ANSWER_EXAMPLES).toHaveLength(2);
    for (const e of ANSWER_EXAMPLES) {
      expect(SYSTEM_PROMPT).toContain(`질문: ${e.question}`);
      expect(SYSTEM_PROMPT).toContain(`답: ${e.answer}`);
    }
    expect(SYSTEM_PROMPT).not.toContain("『마음』");
    expect(SYSTEM_PROMPT).not.toContain("BP-003");
  });
  it("예시의 id·제목이 chunks.json과 정확히 일치한다", () => {
    for (const e of ANSWER_EXAMPLES) {
      const c = chunks.find((x) => x.id === e.id);
      expect(c, e.id).toBeDefined();
      expect(c?.title).toBe(e.title);
      expect(e.answer).toContain(`[${e.id}]`);
      expect(e.answer).toContain(e.title);
    }
  });
});

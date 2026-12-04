import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EvalQuestion } from "./run";
import { QUICK_QUESTION_IDS, modeLabel, selectQuestions } from "./quick";

function loadQuestions(): EvalQuestion[] {
  const raw = readFileSync("eval/questions.json", "utf8");
  return JSON.parse(raw) as EvalQuestion[];
}

function makeQuestion(id: string): EvalQuestion {
  return {
    id,
    question: `q-${id}`,
    type: "in-scope",
    expectedChunkIds: [],
    expectRefusal: false,
  };
}

describe("QUICK_QUESTION_IDS", () => {
  it("eval/questions.json에 실제로 모두 있고, 중복 없고, 개수는 8 이상 14 이하", () => {
    const questions = loadQuestions();
    const ids = new Set(questions.map((q) => q.id));
    for (const id of QUICK_QUESTION_IDS) {
      expect(ids.has(id)).toBe(true);
    }
    expect(new Set(QUICK_QUESTION_IDS).size).toBe(QUICK_QUESTION_IDS.length);
    expect(QUICK_QUESTION_IDS.length).toBeGreaterThanOrEqual(8);
    expect(QUICK_QUESTION_IDS.length).toBeLessThanOrEqual(14);
  });
});

describe("selectQuestions", () => {
  it("full은 전체 순서 그대로, 복사본이라 원본과 다른 배열", () => {
    const all = [makeQuestion("A"), makeQuestion("B"), makeQuestion("C")];
    const out = selectQuestions(all, "full");
    expect(out).toEqual(all);
    expect(out).not.toBe(all);
  });

  it("quick은 목록 id만 원래 순서로 고른다(all이 뒤섞인 순서여도 all 순서를 따른다)", () => {
    const all = [
      makeQuestion("Q-047"),
      makeQuestion("Q-001"),
      makeQuestion("Q-002"),
      makeQuestion("Q-043"),
    ];
    const out = selectQuestions(all, "quick");
    expect(out.map((q) => q.id)).toEqual(["Q-047", "Q-002", "Q-043"]);
  });

  it("없는 id는 건너뛴다", () => {
    const all = [makeQuestion("Q-002"), makeQuestion("Q-999"), makeQuestion("Q-031")];
    const out = selectQuestions(all, "quick");
    expect(out.map((q) => q.id)).toEqual(["Q-002", "Q-031"]);
  });

  it("빈 배열 입력", () => {
    expect(selectQuestions([], "full")).toEqual([]);
    expect(selectQuestions([], "quick")).toEqual([]);
  });

  it('모르는 mode("x" as never)는 full처럼 동작', () => {
    const all = [makeQuestion("A"), makeQuestion("B")];
    const out = selectQuestions(all, "x" as never);
    expect(out).toEqual(all);
    expect(out).not.toBe(all);
  });

  it("실제 eval/questions.json 기준으로 quick 선택 결과의 id 목록이 QUICK_QUESTION_IDS와 같은 집합이다", () => {
    const all = loadQuestions();
    const out = selectQuestions(all, "quick");
    expect(new Set(out.map((q) => q.id))).toEqual(new Set(QUICK_QUESTION_IDS));
  });
});

describe("modeLabel", () => {
  it("두 값을 반환한다", () => {
    expect(modeLabel("full")).toBe("전체 실행");
    expect(modeLabel("quick")).toBe("빠른 모드");
  });
});

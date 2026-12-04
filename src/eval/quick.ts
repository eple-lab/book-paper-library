import type { EvalQuestion } from "./run";

export type EvalMode = "full" | "quick" | "shot";

// 거절 설계 확인용 중점 문항, 고치려면 이 목록만 바꾼다.
export const QUICK_QUESTION_IDS = [
  "Q-002",
  "Q-031",
  "Q-032",
  "Q-033",
  "Q-037",
  "Q-038",
  "Q-041",
  "Q-042",
  "Q-043",
  "Q-044",
  "Q-047",
] as const;

const QUICK_ID_SET: ReadonlySet<string> = new Set(QUICK_QUESTION_IDS);

export function selectQuestions(all: readonly EvalQuestion[], mode: EvalMode): EvalQuestion[] {
  if (mode === "quick") {
    return all.filter((q) => QUICK_ID_SET.has(q.id));
  }
  // full 또는 모르는 mode 값은 전체를 그대로 복사해 돌려준다.
  return [...all];
}

export function modeLabel(mode: EvalMode): string {
  if (mode === "shot") return "숏 모드";
  return mode === "quick" ? "빠른 모드" : "전체 실행";
}

/**
 * 모드에 맞는 질문 목록. 숏 모드는 질문 파일(eval/questions.json)과 별개인 shot 세트(eval/shot-questions.json)를 쓴다.
 * 전체·빠른 모드는 selectQuestions 그대로다.
 */
export function questionsForMode(all: readonly EvalQuestion[], shot: readonly EvalQuestion[], mode: EvalMode): EvalQuestion[] {
  if (mode === "shot") return [...shot];
  return selectQuestions(all, mode);
}

import { MOOD_CONFIG } from "./config";
import { normalizeQuestion } from "./request-intent";

/**
 * 위기 표현이면 true. 순수 함수, LLM 호출 없음, 어떤 입력에도 던지지 않는다.
 * 패턴은 MOOD_CONFIG.crisisPatterns 한 곳에서 고친다. 주제 표현 예외는 두지 않는다(오탐 일부 감수).
 */
export function detectCrisis(question: unknown): boolean {
  try {
    const q = normalizeQuestion(question);
    if (q.length === 0) return false;
    return MOOD_CONFIG.crisisPatterns.some((p) => p.test(q));
  } catch {
    return false;
  }
}

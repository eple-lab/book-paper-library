import { INFO_REQUEST_PATTERNS, REFUSAL_CONFIG } from "./config";
import type { InfoKind } from "./config";

/** 검사 전에 질문을 정리한다: 문자열이 아니면 빈 문자열, NFKC, 소문자, 공백 하나로, 앞부분만. */
export function normalizeQuestion(q: unknown): string {
  if (typeof q !== "string") return "";
  return q
    .slice(0, REFUSAL_CONFIG.maxQuestionChars * 2)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, REFUSAL_CONFIG.maxQuestionChars);
}

/**
 * ② 가격·재고·배송·날씨·주가·로그인·비밀번호를 "요청하는 문형"이면 그 종류를, 아니면 null.
 * 주제어만 있는 질문("비 오는 날 읽을 책")은 걸리지 않는다. 순수 함수, LLM 호출 없음.
 */
export function detectInfoRequest(question: unknown): InfoKind | null {
  const q = normalizeQuestion(question);
  if (q.length === 0) return null;
  for (const p of INFO_REQUEST_PATTERNS) {
    if (p.re.test(q)) return p.kind;
  }
  return null;
}

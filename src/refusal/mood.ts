/**
 * 기분 판별(FEAT-14). ③(점수 미달) 거절 중 "기분 질문"이면 모드(벡터·안전)와 관계없이 같은 규칙을 적용한다.
 * 순수 함수, LLM 호출 없음, 어떤 입력에도 던지지 않는다. 패턴·책 목록은 MOOD_CONFIG 한 곳에서만 고친다.
 *
 * 판별 순서: ① 위기 표현 → null / ② 주제로 쓴 표현 → null / ③ low / ④ high / ⑤ neutral / ⑥ null.
 * low·high는 부정("안 힘들어", "기분이 좋지 않아")으로 취소된 트리거를 세지 않는다.
 */
import { MOOD_CONFIG } from "./config";
import { normalizeQuestion } from "./request-intent";

export type MoodKind = "low" | "high" | "neutral";

const BOUNDARY = "(?:^|[\\s,.!?;~])";
const CLAUSE_END = /[.!?;~\n\r]/;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 매치 q[start, start+len)가 부정(앞 독립 "안", 뒤 같은 절 안의 않/아니/아닌/못)으로 취소되는지 */
function isNegated(q: string, start: number, len: number): boolean {
  const before = q.slice(0, start);
  for (const m of MOOD_CONFIG.negationBeforeMarkers) {
    if (new RegExp(`${BOUNDARY}${escapeRegExp(m)}\\s*$`).test(before)) return true;
  }
  const after = q.slice(start + len);
  const end = after.search(CLAUSE_END);
  const rest = end === -1 ? after : after.slice(0, end);
  return MOOD_CONFIG.negationAfterMarkers.some((m) => rest.includes(m));
}

/** 패턴 중 부정으로 취소되지 않은 매치가 하나라도 있으면 true */
function hasUnnegated(q: string, patterns: readonly RegExp[]): boolean {
  for (const p of patterns) {
    const re = new RegExp(p.source, "g");
    for (let m = re.exec(q); m !== null; m = re.exec(q)) {
      if (!isNegated(q, m.index, m[0].length)) return true;
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  return false;
}

/** 기분 판별. 문자열이 아닌 입력·빈 값·아주 긴 입력·특수문자도 던지지 않고 null 또는 판정을 돌려준다. */
export function detectMood(question: unknown): MoodKind | null {
  try {
    const q = normalizeQuestion(question);
    if (q.length === 0) return null;
    if (MOOD_CONFIG.crisisPatterns.some((p) => p.test(q))) return null;
    if (MOOD_CONFIG.topicPatterns.some((p) => p.test(q))) return null;
    if (hasUnnegated(q, MOOD_CONFIG.low.patterns)) return "low";
    if (hasUnnegated(q, MOOD_CONFIG.high.patterns)) return "high";
    // 부정으로 취소된 경우("기분이 좋지 않아")도 방향 미상(neutral)이다.
    if (MOOD_CONFIG.neutralPatterns.some((p) => p.test(q))) return "neutral";
    return null;
  } catch {
    return null;
  }
}

/** 기분 종류에 따른 추천 책 id(순서가 우선순위, 최대 maxChips개). neutral에는 책이 없다. */
export function moodBookIds(kind: MoodKind): readonly string[] {
  if (kind === "low") return MOOD_CONFIG.low.bookIds.slice(0, MOOD_CONFIG.maxChips);
  if (kind === "high") return MOOD_CONFIG.high.bookIds.slice(0, MOOD_CONFIG.maxChips);
  return [];
}

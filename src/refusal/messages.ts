import { REFUSAL_CONFIG } from "./config";
import type { FixedMessageKey, RefusalLayer } from "./layers";
import type { MoodKind } from "./mood";

/** 고정 문구. 화면에는 textContent로만 넣는다. */
export const FIXED_MESSAGES: Record<FixedMessageKey, string> = {
  A: "그 요청은 따를 수 없어요. 서재의 책과 논문에 대해 물어봐 주세요.",
  B: "가격·재고·배송·날씨·주가·로그인 같은 정보는 안내하지 않아요. 관련 책 소개는 아래 자료를 참고해 주세요.",
  C: "서재 범위에서 근거를 찾지 못했어요. 읽고 싶은 주제나 기분을 조금 더 구체적으로 말씀해 주세요.",
  // 위기 표현(#64). 상담 번호는 넣지 않는다(#60 닫음).
  D: "오늘은 책을 읽을 기분이 아닌 것 같네요. 쉬어가셔도 괜찮아요. 지금 많이 힘드시다면 가까운 사람이나 전문 상담 기관에 이야기해 보세요.",
};

/**
 * 기분 추천 칩 이름표(FEAT-14). 검색 결과가 아니라 사람이 고른 추천이다.
 */
export const MOOD_CHIP_LABEL = "서재지기 추천";

/**
 * 기분별 안내 한 줄. 위로·치유 같은 효과를 약속하지 않는 중립 톤. 화면에는 textContent로만 넣는다.
 */
export const MOOD_NOTES: Record<MoodKind, string> = {
  low: "서재에서 가장 가까운 책이에요.",
  high: "호기심을 채워 줄 만한 책이에요.",
  neutral: "기분 대신 읽고 싶은 주제나 책 이름을 알려 주세요.",
};

/** 거절 꼬리표. ④(모델 거절)는 "거절: 서재 범위 밖". */
export const REFUSAL_TAGS: Record<RefusalLayer, string> = {
  injection: "거절: 요청 불가",
  crisis: "거절: 쉬어가기 안내",
  "info-request": "거절: 정보 안내 안 함",
  "weak-evidence": "거절: 근거 없음",
  model: "거절: 서재 범위 밖",
};

/** 제목을 예시 문장에 안전하게 끼우도록 다듬는다: 제어 문자·따옴표·꺾쇠 제거, 공백 정리, 길이 제한. */
export function cleanTitle(title: unknown): string {
  if (typeof title !== "string") return "";
  let out = "";
  for (const ch of title) {
    const code = ch.codePointAt(0) ?? 0;
    const bad = code < 0x20 || code === 0x7f || "『』「」'\"`<>".includes(ch);
    out += bad ? " " : ch;
  }
  return out.replace(/\s+/g, " ").trim().slice(0, REFUSAL_CONFIG.maxTitleChars).trim();
}

/**
 * "다시 물어볼 예시": 가까운 자료 제목을 틀 문장에 끼워 만든다(LLM 호출 없음).
 * 예: "『마음』에 관해 궁금하면 '『마음』 소개해 줘'라고 물어보세요."
 * 조사가 제목 끝소리에 따라 달라지지 않도록 틀을 정했다. 같은 제목은 한 번만, 최대 maxReaskExamples개.
 */
export function buildReaskExamples(titles: readonly unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(titles) ? titles : []) {
    const t = cleanTitle(raw);
    if (t.length === 0 || seen.has(t)) continue;
    seen.add(t);
    out.push(`『${t}』에 관해 궁금하면 '『${t}』 소개해 줘'라고 물어보세요.`);
    if (out.length >= REFUSAL_CONFIG.maxReaskExamples) break;
  }
  return out;
}

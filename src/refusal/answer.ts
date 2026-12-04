import type { RefuseDecision, RefusalLayer } from "./layers";
import { moodBookIds } from "./mood";
import type { MoodKind } from "./mood";
import { resolveMarker } from "./marker";
import { FIXED_MESSAGES, MOOD_CHIP_LABEL, MOOD_NOTES, REFUSAL_TAGS } from "./messages";

/** 채팅 화면과 평가 실행이 함께 쓰는, 거절 결과를 화면·기록용 값으로 바꾸는 함수들. */

export interface RefusalOutcome {
  /** 거절한 겹(평가 기록의 refusalLayer) */
  layer: RefusalLayer;
  /** 답변 본문(고정 문구 또는 모델 문장) */
  text: string;
  /** 꼬리표 */
  tag: string;
  /** 가까운 자료 칩을 보일지(②·④만 true) */
  showNearbyChips: boolean;
  /** ③으로 거절된 기분 질문이면 "서재지기 추천" 정보(FEAT-14), 아니면 null. 고정 문구 C 본문은 그대로다. */
  mood: MoodRecommendation | null;
}

/** 기분 추천: 안내 한 줄과 사람이 고른 책 id(검색 결과 아님). neutral은 책 없이 안내만. */
export interface MoodRecommendation {
  kind: MoodKind;
  label: string;
  note: string;
  bookIds: readonly string[];
}

/** ①②③ 거절 결정 → 고정 문구·꼬리표·칩 여부 */
export function fixedRefusal(d: RefuseDecision): RefusalOutcome {
  const mood: MoodRecommendation | null =
    d.layer === "weak-evidence" && d.mood
      ? { kind: d.mood, label: MOOD_CHIP_LABEL, note: MOOD_NOTES[d.mood], bookIds: moodBookIds(d.mood) }
      : null;
  return { layer: d.layer, text: FIXED_MESSAGES[d.message], tag: REFUSAL_TAGS[d.layer], showNearbyChips: d.showNearbyChips, mood };
}

export interface ModelAnswer {
  /** 모델이 거절했으면 true(④). 자료 id를 붙인 추천이면 표식이 있어도 false */
  refused: boolean;
  /** 표식을 지운 본문. 거절인데 본문이 비면 고정 문구 C로 대신한다 */
  text: string;
  /** 표식이 있었지만 추천으로 처리했으면 true */
  markerIgnored: boolean;
}

/** ④ 모델 답변 전체를 마무리한다: 표식 판정·제거, 거절이면 거절을 존중(추천으로 바꾸지 않음). */
export function finalizeModelAnswer(raw: string, knownIds: Iterable<string>): ModelAnswer {
  const r = resolveMarker(raw, knownIds);
  if (r.refused && r.text.trim().length === 0) return { refused: true, text: FIXED_MESSAGES.C, markerIgnored: false };
  return { refused: r.refused, text: r.text, markerIgnored: r.markerIgnored };
}

/** ④ 모델 거절의 꼬리표 */
export const MODEL_REFUSAL_TAG = REFUSAL_TAGS.model;

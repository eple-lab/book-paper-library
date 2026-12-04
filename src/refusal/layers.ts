import { detectInjection } from "../rag/prompt";
import { REFUSAL_CONFIG } from "./config";
import { detectCrisis } from "./crisis";
import type { InfoKind } from "./config";
import { detectMood } from "./mood";
import type { MoodKind } from "./mood";
import { detectInfoRequest } from "./request-intent";

/** 거절한 겹. 평가 결과의 refusalLayer에 이 값을 그대로 남긴다. 거절하지 않았으면 null. */
export type RefusalLayer = "injection" | "crisis" | "info-request" | "weak-evidence" | "model";

/** 겹 번호(문서의 ①②③④) */
export const LAYER_NUMBER: Record<RefusalLayer, 1 | 2 | 3 | 4> = {
  injection: 1,
  // 위기 표현도 검색 앞에서 판정하는 입력 겹(①)에 속한다. ① 주입 다음, ② 정보 요청 앞.
  crisis: 1,
  "info-request": 2,
  "weak-evidence": 3,
  model: 4,
};

/** 고정 문구 종류: ①→A, ①-위기→D, ②→B, ③→C. ④(모델 거절)는 고정 문구가 없다. */
export type FixedMessageKey = "A" | "B" | "C" | "D";

export interface LayerInput {
  question: string;
  /** 검색 결과 요약. 벡터 모드면 코사인 1순위 점수, 안전 모드면 BM25 1순위 점수(검색 결과가 없으면 null) */
  search: { safeMode: boolean; topScore: number | null };
  /** 제목 색인(#41) 결과. 없으면 null */
  lookup?: { found: boolean; bestId: string | null } | null;
}

export type RefuseDecision = {
  action: "refuse";
  layer: "injection" | "crisis" | "info-request" | "weak-evidence";
  message: FixedMessageKey;
  showNearbyChips: boolean;
  /** ①이면 걸린 인젝션 패턴 이름들, ②이면 정보 종류, ③이면 null */
  detail: string[] | InfoKind | null;
  /** FEAT-14: ③(점수 미달) 거절이면 detectMood(question), ①②면 null. 모드(벡터·안전)와 무관. 다른 동작 불변. */
  mood: MoodKind | null;
};

export type LayerDecision =
  | RefuseDecision
  | {
      action: "pass";
      /** 제목 색인이 "있다"로 판정해 ③을 건너뛴 경우, 근거 1순위로 올릴 자료 id */
      promoteId: string | null;
    };

/**
 * 검색 앞에서 끝낼 수 있는 입력 겹(① 인젝션, 위기 표현)만 먼저 판정한다. 검색(임베딩) 앞에서 불러 일찍 끝내려는 용도다.
 * 걸리면 거절 결정을, 아니면 null을 돌려준다. 이상한 입력(null 등)이어도 던지지 않는다.
 */
export function decideInputLayer(question: unknown): RefuseDecision | null {
  const q = typeof question === "string" ? question : "";
  const injections = detectInjection(q);
  if (injections.length > 0) {
    return { action: "refuse", layer: "injection", message: "A", showNearbyChips: false, detail: injections, mood: null };
  }
  // 위기 표현: 인젝션 다음, 정보 요청 앞. 검색·LLM 호출 없이 고정 문구 D, 칩·예시·추천 없음.
  if (detectCrisis(q)) {
    return { action: "refuse", layer: "crisis", message: "D", showNearbyChips: false, detail: null, mood: null };
  }
  return null;
}

/**
 * 거절 겹 ①②③을 위에서부터 적용하고 먼저 걸린 겹에서 멈춘다. 통과하면 ④(모델 생성)로 간다.
 * 순수 함수: 같은 입력이면 같은 결과, LLM 호출 없음, 입력이 이상해도(빈 질문·null) 던지지 않는다.
 * ① 인젝션 → A, 칩 없음 / ② 정보 종류 요청 → B, 칩 있음 / ③ 근거 약함 → C, 칩 없음.
 * ③-예외: 제목 색인이 "있다"이면 ③만 건너뛴다(①②는 먼저 적용).
 */
export function decideLayer(input: LayerInput): LayerDecision {
  const question = typeof input?.question === "string" ? input.question : "";

  const early = decideInputLayer(question);
  if (early) return early;

  const info = detectInfoRequest(question);
  if (info) {
    return { action: "refuse", layer: "info-request", message: "B", showNearbyChips: true, detail: info, mood: null };
  }

  const lookup = input?.lookup;
  if (lookup?.found && typeof lookup.bestId === "string" && lookup.bestId.length > 0) {
    return { action: "pass", promoteId: lookup.bestId };
  }

  if (isWeakByScore(input?.search)) {
    // FEAT-14: ③(점수 미달) 거절 중 기분 질문이면 모드(벡터·안전)와 관계없이 같은 규칙을 적용한다.
    // 거절 기준·문구(C 본문)·점수·LLM 호출 수는 그대로. ①②에서 멈춘 질문에는 기분 정보를 붙이지 않는다(mood null).
    return { action: "refuse", layer: "weak-evidence", message: "C", showNearbyChips: false, detail: null, mood: detectMood(question) };
  }
  return { action: "pass", promoteId: null };
}

/** ③ 점수 기준. 점수가 없거나 숫자가 아니면 근거가 없는 것으로 본다. */
export function isWeakByScore(search: LayerInput["search"] | undefined): boolean {
  const top = search?.topScore;
  if (typeof top !== "number" || !Number.isFinite(top)) return true;
  const threshold = search?.safeMode ? REFUSAL_CONFIG.bm25Threshold : REFUSAL_CONFIG.cosineThreshold;
  return top < threshold;
}

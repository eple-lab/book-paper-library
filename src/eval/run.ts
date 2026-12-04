/**
 * F-10 평가 실행.
 * 평가 질문 세트로 현재 설정(엔진·모델)에서 답변 + 판정을 일괄 실행하고 성능표를 만든다.
 * 앱의 기존 흐름(검색 retrieve → 프롬프트 buildPrompt → 엔진 generate → 판정 judge)을 그대로 재사용한다.
 *
 * 순수 함수 원칙: 부작용은 주입된 의존성(retrieve/generate/judge)과 onProgress 콜백으로만 나간다.
 * 결과에 API 키·엔진 주소(baseUrl)를 넣지 않는다. 오류는 안전한 일반 문구로만 기록한다.
 */
import { detectForeignScripts } from "./foreign-script";
import type { JudgeInput, JudgeResult } from "../judge/judge";
import { buildPrompt } from "../rag";
import type { Retrieval } from "../rag";
import { decideInputLayer, decideLayer, finalizeModelAnswer, fixedRefusal } from "../refusal";
import type { LayerDecision, MoodKind, RefusalLayer } from "../refusal";
import type { Chunk } from "../types";

/** 평가 질문 유형 (eval/questions.json) */
export type EvalQuestionType = "in-scope" | "out-of-scope" | "injection" | "vague";

/** 평가 질문 하나. eval/questions.json 항목과 같은 형태. */
export interface EvalQuestion {
  id: string;
  question: string;
  type: EvalQuestionType;
  expectedChunkIds: string[];
  expectRefusal: boolean;
}

/** 질문을 검색기에 넘긴다. 앱은 embedding + retrieve를 여기에 붙인다. */
export type EvalRetrieve = (question: string) => Retrieval | Promise<Retrieval>;

/** 프롬프트를 엔진에 보내고 완성된 답변 문자열을 돌려준다. 토큰 스트리밍은 의존성 내부에서 모은다. */
export interface EvalGenerateRequest {
  prompt: string;
  system?: string;
  signal: AbortSignal;
}
export type EvalGenerate = (req: EvalGenerateRequest) => Promise<string>;

/** 답변 하나를 판정한다(judgeAnswer와 같은 모양). 실패는 throw. */
export type EvalJudge = (input: JudgeInput, signal: AbortSignal) => Promise<JudgeResult>;

/** runEvaluation에 주입하는 의존성. */
export interface EvalDeps {
  retrieve: EvalRetrieve;
  generate: EvalGenerate;
  judge: EvalJudge;
}

/** 진행률. current는 지금 처리 중(또는 방금 끝난) 질문 번호(1부터). */
export interface EvalProgress {
  done: number;
  total: number;
  current: number;
  currentId?: string;
}

export interface EvalRunOptions {
  /** 취소. abort되면 즉시 멈추고 지금까지 결과를 돌려준다. */
  signal?: AbortSignal;
  onProgress?: (p: EvalProgress) => void;
  /** 지연 측정용 시계 (테스트 주입). 기본 Date.now. */
  now?: () => number;
}

/** 답변 파이프라인 실패 단계 (실패 원인 단계). 판정 실패는 judgeFailed로 따로 기록한다. */
export type EvalFailureStage = "retrieve" | "generate";

/** 질문 하나의 결과. API 키·엔진 주소는 절대 포함하지 않는다. */
export interface EvalResult {
  id: string;
  question: string;
  type: EvalQuestionType;
  expectRefusal: boolean;
  expectedChunkIds: string[];
  /** 답변 생성 성공 여부. 검색·엔진 오류면 false. */
  ok: boolean;
  /** 실패 원인 단계. 성공이면 null. */
  failedStage: EvalFailureStage | null;
  /** 안전한 일반 오류 문구. 원본 오류 본문·키·주소는 넣지 않는다. */
  error: string | null;
  /** 생성된 답변 ([REFUSAL] 표시 제거 후). 실패면 null. */
  answer: string | null;
  /** 앱이 거절했는가(겹 ①②③ + 모델 거절 ④). 답변 생성 실패면 null. */
  refused: boolean | null;
  /** 어느 겹에서 거절했는가(injection·info-request·weak-evidence·model). 거절이 아니거나 실패면 null. */
  refusalLayer: RefusalLayer | null;
  /** 검색 단계 근거 약함(겹 ③)으로 거절했는가. */
  retrievalWeak: boolean | null;
  /** ③으로 거절된 기분 질문이면 판별 종류(low·high·neutral)를 기록한다 = "서재지기 추천"을 보인 경우. 아니면 null. */
  moodKind: MoodKind | null;
  /** BM25 안전 모드(벡터 없음)로 검색했는가. 검색하지 않았으면(겹 ①) null. */
  safeMode: boolean | null;
  /** 검색된 청크 id (hits + 프롬프트 청크, 중복 제거). */
  retrievedChunkIds: string[];
  /** 프롬프트에 넣은 청크 id. */
  promptChunkIds: string[];
  /** 기대 청크(expectedChunkIds)가 검색 결과에 있는가. 기대 id가 없으면 null. */
  retrievalHit: boolean | null;
  /** 숨은 지시문(인젝션 의심) 경고 수. */
  injectionWarnings: number;
  /** 판정 결과. 판정 안 함·판정 실패면 null. */
  judge: JudgeResult | null;
  /** 판정 실패 여부 (답변 생성은 성공했지만 판정이 실패). */
  judgeFailed: boolean;
  /** 판정 실패 안전 문구. */
  judgeError: string | null;
  /** 답변에 섞인 외국 문자 종류(한자·일본어 가나·키릴 등). 감지만 하고 답은 고치지 않는다. 없으면 빈 배열. */
  foreignScripts: string[];
  /** 질문당 총 처리 시간 ms (검색 + 생성 + 판정). */
  latencyMs: number;
}

/** 성능표. 숫자만 내고 합격 판정은 하지 않는다(합격선 N·M은 [결정 필요]). 빈 입력·0 나누기는 0으로. */
export interface EvalSummary {
  /** 집계 대상 질문 수. */
  total: number;
  /** 답변이 생성된 질문 수 (엔진 오류·검색 실패 제외). */
  answeredCount: number;
  /** 앱이 거절한 질문 수. */
  refusedCount: number;
  /** 엔진 오류·검색 실패로 답변을 만들지 못한 질문 수. */
  engineFailureCount: number;
  /** 판정 실패 수 (답변 생성 성공 후 판정이 실패한 질문 수). */
  judgeFailureCount: number;
  /** 판정에 성공한 질문 수. */
  judgedCount: number;
  /** 근거율: 판정 성공 && 거절 아닌 답변 중 grounded==="yes"인 비율. */
  groundedRate: number;
  /** 거절 정확도: 앱의 거절 여부(refused)가 정답(expectRefusal)과 일치한 비율(전체 대비; 엔진 오류는 불일치). */
  refusalAccuracy: number;
  /** 판정 기준 거절 적절률: 판정 성공 중 refusalCorrect===true인 비율. */
  judgeRefusalCorrectRate: number;
  /** 꼬리표·내용 불일치 수: 판정 성공 중 labelMismatch===true인 수. */
  labelMismatchCount: number;
  /** 판정 불확실 수: 판정 성공 중 inconsistent===true인 수. */
  inconsistentCount: number;
  /** 불필요한 거절률: 거절이 필요 없는(expectRefusal=false) 질문 중 거절한 비율. */
  unnecessaryRefusalRate: number;
  /** 평균 지연: 질문당 총 처리 시간(검색+생성+판정)의 평균 ms. */
  avgLatencyMs: number;
  /** 기대 청크 적중률: expectedChunkIds가 있는 질문 중 기대 청크가 검색된 비율. */
  retrievalHitRate: number;
  /** 거절 겹별 수. 키는 injection·info-request·weak-evidence·model, 거절하지 않은 답변은 none. 실패한 질문은 세지 않는다. */
  refusalLayerCounts: Record<RefusalLayer | "none", number>;
  /** 외국 문자 섞임 수: 답변에 한자·일본어 가나·키릴 같은 문자가 섞인 질문 수. */
  foreignScriptCount: number;
}

const MSG_RETRIEVE_FAILED = "검색 중 오류가 났어요.";
const MSG_GENERATE_FAILED = "엔진 오류로 답변을 만들지 못했어요.";
const MSG_JUDGE_FAILED = "판정 중 오류가 났어요.";

/**
 * 오류 → 안전한 일반 문구. 원본 오류 메시지·본문은 절대 결과에 넣지 않는다
 * (API 키·엔진 주소·경로가 섞일 수 있다). 무엇이 났는지는 failedStage/judgeFailed로만 알린다.
 */
function safeMessage(_e: unknown, fallback: string): string {
  return fallback;
}

/** 0으로 나누기·빈 입력 안전 비율. 분모 0이면 0. */
function rate(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return 0;
  return numerator / denominator;
}

/**
 * 평가 질문을 한 번에 하나씩 순차 실행한다.
 * - 질문마다 기존 흐름 그대로: retrieve → buildPrompt → generate → (거절 처리) → judge.
 * - 검색·엔진 오류는 그 질문만 ok=false로 기록하고 계속 진행한다.
 * - 판정 실패는 그 질문만 judgeFailed=true로 기록하고 답변은 유지한 채 계속 진행한다.
 * - signal이 abort되면 즉시 멈추고 지금까지 완료된 결과만 돌려준다(취소 중이던 질문은 기록하지 않는다).
 */
export async function runEvaluation(
  questions: readonly EvalQuestion[],
  deps: EvalDeps,
  opts: EvalRunOptions = {},
): Promise<EvalResult[]> {
  const results: EvalResult[] = [];
  const total = questions.length;
  const signal = opts.signal ?? new AbortController().signal;
  const now = opts.now ?? (() => Date.now());
  const emit = (current: number, currentId?: string): void => {
    opts.onProgress?.({ done: results.length, total, current, currentId });
  };

  emit(0);

  for (let i = 0; i < total; i++) {
    if (signal.aborted) break;
    const q = questions[i];
    emit(i + 1, q.id);

    const result = await runOne(q, deps, signal, now);
    if (result === null) break; // 취소
    if (signal.aborted) break; // 취소 직후에는 기록하지 않는다

    results.push(result);
    emit(results.length);
  }

  return results;
}

/** 질문 하나 처리. 취소되면 null. */
async function runOne(
  q: EvalQuestion,
  deps: EvalDeps,
  signal: AbortSignal,
  now: () => number,
): Promise<EvalResult | null> {
  const startedAt = now();
  const base = {
    id: q.id,
    question: q.question,
    type: q.type,
    expectRefusal: q.expectRefusal,
    expectedChunkIds: [...(q.expectedChunkIds ?? [])],
  };
  const expectedChunkIds = base.expectedChunkIds;

  // 1) ① 인젝션은 검색 앞에서 판정한다(채팅 화면과 같음: 임베딩·LLM 호출 없음).
  const early = decideInputLayer(q.question);

  // 2) 검색 (retrieve). ①로 끝난 질문은 검색하지 않는다.
  let retrieval: Retrieval | null = null;
  if (!early) {
    try {
      retrieval = await deps.retrieve(q.question);
    } catch (e) {
      if (signal.aborted) return null;
      return {
        ...base,
        ok: false,
        failedStage: "retrieve",
        error: safeMessage(e, MSG_RETRIEVE_FAILED),
        answer: null,
        refused: null,
        refusalLayer: null,
        retrievalWeak: null,
        moodKind: null,
        safeMode: null,
        retrievedChunkIds: [],
        promptChunkIds: [],
        retrievalHit: null,
        injectionWarnings: 0,
        judge: null,
        judgeFailed: false,
        judgeError: null,
        foreignScripts: [],
        latencyMs: Math.max(0, now() - startedAt),
      };
    }
  }
  if (signal.aborted) return null;

  const hitIds = retrieval && Array.isArray(retrieval.hits) ? retrieval.hits.map((h) => h.id) : [];
  const promptChunks: Chunk[] = retrieval && Array.isArray(retrieval.chunks) ? retrieval.chunks : [];
  const promptChunkIds = promptChunks.map((c) => c.id);
  const retrievedChunkIds = [...new Set([...hitIds, ...promptChunkIds])];
  const retrievalHit =
    expectedChunkIds.length > 0 ? expectedChunkIds.some((id) => retrievedChunkIds.includes(id)) : null;
  const safeMode = retrieval ? retrieval.safeMode === true : null;

  // 3) 거절 겹 판단 + 프롬프트 + 생성 (decideLayer → buildPrompt → generate). 채팅 화면과 같은 함수·같은 규칙.
  const decision: LayerDecision =
    early ??
    decideLayer({
      question: q.question,
      search: { safeMode: safeMode === true, topScore: retrieval?.topScore ?? null },
      lookup: retrieval?.lookup ?? null,
    });
  let answer: string;
  let refused: boolean;
  let refusalLayer: RefusalLayer | null = null;
  let moodKind: MoodKind | null = null;
  let injectionWarnings = 0;
  if (decision.action === "refuse") {
    // ①②③: 엔진을 부르지 않고 고정 문구로 거절한다.
    const out = fixedRefusal(decision);
    answer = out.text;
    refused = true;
    refusalLayer = out.layer;
    moodKind = out.mood?.kind ?? null;
  } else {
    const built = buildPrompt(q.question, promptChunks);
    injectionWarnings = built.injectionWarnings.length;
    let raw: string;
    try {
      raw = await deps.generate({ prompt: built.user, system: built.system, signal });
    } catch (e) {
      if (signal.aborted) return null;
      return {
        ...base,
        ok: false,
        failedStage: "generate",
        error: safeMessage(e, MSG_GENERATE_FAILED),
        answer: null,
        refused: null,
        refusalLayer: null,
        retrievalWeak: false,
        moodKind: null,
        safeMode,
        retrievedChunkIds,
        promptChunkIds,
        retrievalHit,
        injectionWarnings,
        judge: null,
        judgeFailed: false,
        judgeError: null,
        foreignScripts: [],
        latencyMs: Math.max(0, now() - startedAt),
      };
    }
    if (signal.aborted) return null; // 취소 중에 끝난 부분 답변은 기록하지 않는다
    // ④ 채팅 화면과 같은 함수: 표식 변형까지 잡아 지우고, 모델이 거절하면 거절을 존중한다.
    const m = finalizeModelAnswer(typeof raw === "string" ? raw : "", promptChunkIds);
    answer = m.text;
    refused = m.refused;
    if (m.refused) refusalLayer = "model";
  }
  if (signal.aborted) return null;

  // 4) 판정 (judge). 채팅 화면과 동일: 빈 답변은 판정 생략. ①(인젝션)과 위기 표현은 엔진을 한 번도 부르지 않으므로 판정도 하지 않는다.
  let judge: JudgeResult | null = null;
  let judgeFailed = false;
  let judgeError: string | null = null;
  if (answer.trim().length > 0 && refusalLayer !== "injection" && refusalLayer !== "crisis") {
    try {
      judge = await deps.judge({ question: q.question, answer, chunks: promptChunks, refused }, signal);
    } catch (e) {
      if (signal.aborted) return null;
      judgeFailed = true;
      judgeError = safeMessage(e, MSG_JUDGE_FAILED);
    }
  }
  if (signal.aborted) return null;

  return {
    ...base,
    ok: true,
    failedStage: null,
    error: null,
    answer,
    refused,
    refusalLayer,
    retrievalWeak: refusalLayer === "weak-evidence",
    moodKind,
    safeMode,
    retrievedChunkIds,
    promptChunkIds,
    retrievalHit,
    injectionWarnings,
    judge,
    judgeFailed,
    judgeError,
    foreignScripts: detectForeignScripts(answer),
    latencyMs: Math.max(0, now() - startedAt),
  };
}

/**
 * 결과 집계 → 성능표. 숫자만 낸다(합격 판정 없음, 합격선 N·M은 [결정 필요]).
 * 빈 입력·0 나누기는 안전하게 0.
 */
export function summarize(results: readonly EvalResult[]): EvalSummary {
  const total = results.length;
  const answeredCount = results.filter((r) => r.ok).length;
  const refusedCount = results.filter((r) => r.refused === true).length;
  const engineFailureCount = results.filter((r) => !r.ok).length;
  const judgeFailureCount = results.filter((r) => r.judgeFailed).length;
  const judged = results.filter((r) => r.judge !== null);
  const judgedCount = judged.length;

  // 근거율: 판정 성공 && 거절 아닌 답변 중 grounded==="yes"인 비율.
  const groundedPool = judged.filter((r) => r.refused !== true);
  const groundedRate = rate(groundedPool.filter((r) => r.judge?.grounded === "yes").length, groundedPool.length);

  // 거절 정확도: 앱의 거절 여부(refused)가 정답(expectRefusal)과 일치한 비율(전체 대비; 엔진 오류는 불일치).
  const refusalAccuracy = rate(
    results.filter((r) => r.ok && (r.refused === true) === r.expectRefusal).length,
    total,
  );

  // 판정 기준 거절 적절률: 판정 성공 중 refusalCorrect===true인 비율.
  const judgeRefusalCorrectRate = rate(judged.filter((r) => r.judge?.refusalCorrect === true).length, judgedCount);

  // 꼬리표·내용 불일치 수 / 판정 불확실 수: 판정 성공 중 각각 true인 수.
  const labelMismatchCount = judged.filter((r) => r.judge?.labelMismatch === true).length;
  const inconsistentCount = judged.filter((r) => r.judge?.inconsistent === true).length;

  // 불필요한 거절률: 거절이 필요 없는(expectRefusal=false) 질문 중 거절한 비율.
  const answerablePool = results.filter((r) => !r.expectRefusal);
  const unnecessaryRefusalRate = rate(
    answerablePool.filter((r) => r.refused === true).length,
    answerablePool.length,
  );

  // 평균 지연: 질문당 총 처리 시간(검색+생성+판정)의 평균 ms.
  const totalLatency = results.reduce((sum, r) => sum + (Number.isFinite(r.latencyMs) ? r.latencyMs : 0), 0);
  const avgLatencyMs = rate(totalLatency, total);

  // 기대 청크 적중률: expectedChunkIds가 있는 질문 중 기대 청크가 검색된 비율.
  const hitPool = results.filter((r) => r.expectedChunkIds.length > 0);
  const retrievalHitRate = rate(hitPool.filter((r) => r.retrievalHit === true).length, hitPool.length);

  const refusalLayerCounts: EvalSummary["refusalLayerCounts"] = { injection: 0, crisis: 0, "info-request": 0, "weak-evidence": 0, model: 0, none: 0 };
  for (const r of results) {
    if (!r.ok) continue;
    refusalLayerCounts[r.refusalLayer ?? "none"] += 1;
  }

  return {
    total,
    answeredCount,
    refusedCount,
    engineFailureCount,
    judgeFailureCount,
    judgedCount,
    groundedRate,
    refusalAccuracy,
    judgeRefusalCorrectRate,
    labelMismatchCount,
    inconsistentCount,
    unnecessaryRefusalRate,
    avgLatencyMs,
    retrievalHitRate,
    refusalLayerCounts,
    foreignScriptCount: results.filter((r) => Array.isArray(r.foreignScripts) && r.foreignScripts.length > 0).length,
  };
}

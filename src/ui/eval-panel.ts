/**
 * F-10 평가 실행 패널 (별도 패널).
 * 평가 실행 버튼, 진행률(몇 번째 질문/전체), 취소 버튼, 결과 표, JSON 다운로드 버튼.
 * 화면 글은 textContent만 쓴다. innerHTML을 쓰지 않는다.
 * 다운로드는 Blob + URL.createObjectURL, 끝나면 revokeObjectURL.
 * 결과에 API 키·엔진 주소를 넣지 않는다(엔진 종류·모델 이름만).
 */
import questions from "../../eval/questions.json";
import shotQuestions from "../../eval/shot-questions.json";
import { createAdapter } from "../engines";
import { DEFAULT_DOC_PREFIX, EMBED_MODEL_REPO } from "../embedding";
import type { QueryEmbedder, Vectorstore } from "../embedding";
import { GROUNDED_LABEL, judgeAnswer } from "../judge/judge";
import type { JudgeInput, JudgeResult } from "../judge/judge";
import { retrieve } from "../rag";
import type { Retrieval } from "../rag";
import { modeLabel, questionsForMode, selectQuestions } from "../eval/quick";
import type { EvalMode } from "../eval/quick";
import { runEvaluation, summarize } from "../eval/run";
import type { EvalDeps, EvalProgress, EvalQuestion, EvalResult, EvalSummary } from "../eval/run";
import type { Chunk } from "../types";
import { el } from "./dom";
import type { SettingsPanel } from "./settings";

const JUDGE_TIMEOUT_MS = 90_000;

/** eval/questions.json. 형태가 맞는지는 호출하는 쪽에서 보장. */
export const EVAL_QUESTIONS = questions as unknown as EvalQuestion[];

/** eval/shot-questions.json (숏 모드 3문항). 질문 파일과 형식이 같고 별개의 세트다. */
export const SHOT_QUESTIONS = shotQuestions as unknown as EvalQuestion[];

export interface EvalPanel {
  root: HTMLElement;
}

export interface EvalPanelOptions {
  /** 현재 엔진·모델 설정을 읽는다 (settings.get()). 키·주소는 결과에 넣지 않는다. */
  settings: Pick<SettingsPanel, "get">;
  /** 질문 임베딩 (채팅과 같은 임베더). 없으면 BM25 안전 모드. */
  embedder?: QueryEmbedder | null;
  /** 현재 서재 청크. */
  getChunks: () => Chunk[];
  /** 현재 벡터스토어. 없으면 BM25 안전 모드. */
  getStore: () => Vectorstore | null;
  /** 평가 질문 세트. 기본은 eval/questions.json. */
  questionSet?: EvalQuestion[];
  /** 숏 모드 질문 세트. 기본은 eval/shot-questions.json. */
  shotQuestionSet?: EvalQuestion[];
}

/** JSON 다운로드용 저장 형태. API 키·엔진 주소(baseUrl)는 넣지 않는다. */
export interface EvalReport {
  generatedAt: string;
  engine: { kind: string; model: string };
  totalQuestions: number;
  summary: EvalSummary;
  results: EvalResult[];
  /** 실행 모드. 빠른 모드 결과는 일부 문항만 돌린 것이라 전체 결과와 합산·비교하지 않는다. */
  mode: EvalMode;
  /** 평가 질문 세트 전체 크기(빠른 모드에서도 전체 크기를 남겨 일부만 돌렸음이 드러나게 한다) */
  questionSetSize: number;
}

/** 리포트를 만든다. 키·주소는 넣지 않는다(엔진 종류·모델 이름만). */
export function buildEvalReport(p: {
  mode: EvalMode;
  questionSetSize: number;
  engine: { kind: string; model: string };
  results: EvalResult[];
  generatedAt?: string;
}): EvalReport {
  return {
    generatedAt: p.generatedAt ?? new Date().toISOString(),
    engine: { kind: p.engine.kind, model: p.engine.model },
    totalQuestions: p.results.length,
    summary: summarize(p.results),
    results: p.results,
    mode: p.mode,
    questionSetSize: p.questionSetSize,
  };
}

/** 빠른·숏 모드 결과에 붙이는 안내(합산·비교 금지). 전체 모드면 null. */
export function modeNotice(report: Pick<EvalReport, "mode" | "totalQuestions" | "questionSetSize">): string | null {
  if (report.mode === "shot") {
    return `${modeLabel("shot")} 결과입니다(숏 세트 ${report.totalQuestions}문항, 전체 ${report.questionSetSize}문항과 별개). 일부 문항만 돌린 결과라 전체 결과와 합산·비교하지 마세요.`;
  }
  if (report.mode !== "quick") return null;
  return `${modeLabel("quick")} 결과입니다(전체 ${report.questionSetSize}문항 중 ${report.totalQuestions}문항). 일부 문항만 돌린 결과라 전체 결과와 합산·비교하지 마세요.`;
}

export function createEvalPanel(opts: EvalPanelOptions): EvalPanel {
  const allQuestions = opts.questionSet ?? EVAL_QUESTIONS;
  const shotSet = opts.shotQuestionSet ?? SHOT_QUESTIONS;
  // 개발이 끝날 때까지 기본 선택은 숏(자원 절약). 전체·빠른 모드는 그대로 고를 수 있다.
  let mode: EvalMode = "shot";

  let running = false;
  let controller: AbortController | null = null;
  let lastReport: EvalReport | null = null;

  const quickCount = selectQuestions(allQuestions, "quick").length;
  const modeSelect = el("select", { attrs: { id: "eval-mode", "aria-label": "실행 모드" } }, [
    el("option", { text: `${modeLabel("shot")} (${shotSet.length}문항)`, attrs: { value: "shot" } }),
    el("option", { text: `${modeLabel("full")} (${allQuestions.length}문항)`, attrs: { value: "full" } }),
    el("option", { text: `${modeLabel("quick")} (중점 ${quickCount}문항)`, attrs: { value: "quick" } }),
  ]);
  modeSelect.addEventListener("change", () => {
    mode = modeSelect.value === "quick" ? "quick" : modeSelect.value === "full" ? "full" : "shot";
  });
  const noticeHost = el("p", { cls: "eval-mode-notice", attrs: { role: "status" } });
  const runBtn = el("button", { text: "평가 실행", attrs: { type: "button", id: "eval-run-btn" } });
  const cancelBtn = el("button", { text: "취소", attrs: { type: "button", id: "eval-cancel-btn", disabled: "" } });
  const downloadBtn = el("button", {
    text: "JSON 다운로드",
    attrs: { type: "button", id: "eval-download-btn", disabled: "" },
  });
  const progress = el("p", { cls: "eval-progress", attrs: { role: "status", "aria-live": "polite" } });
  const summaryHost = el("div", { cls: "eval-summary" });
  const tableHost = el("div", { cls: "eval-table-host" });

  /** 실행 중에는 실행 버튼 잠금(연타 방지). */
  const updateControls = (): void => {
    runBtn.disabled = running;
    modeSelect.disabled = running;
    cancelBtn.disabled = !running;
    downloadBtn.disabled = lastReport === null;
  };

  cancelBtn.addEventListener("click", () => controller?.abort());
  downloadBtn.addEventListener("click", () => {
    if (lastReport) downloadJson(lastReport);
  });
  runBtn.addEventListener("click", () => void run());

  async function run(): Promise<void> {
    if (running) return; // 연타 방지
    running = true;
    controller = new AbortController();
    const { signal } = controller;
    const runMode = mode; // 이번 실행의 모드는 시작할 때 고정한다
    const questions = questionsForMode(allQuestions, shotSet, runMode);
    updateControls();
    setProgress({ done: 0, total: questions.length, current: 0 });
    tableHost.replaceChildren();
    summaryHost.replaceChildren();
    noticeHost.textContent = "";

    // 앱의 기존 흐름을 그대로 재사용한다: retrieve → buildPrompt → generate → judge.
    const deps: EvalDeps = {
      retrieve: (question) => retrieveForEval(question, opts, signal),
      generate: async (req) => {
        const { kind, cfg } = opts.settings.get();
        let text = "";
        await createAdapter(kind, cfg).generate(req, (t) => {
          text += t;
        });
        return text;
      },
      judge: (input, sig) => judgeForEval(opts.settings, input, sig),
    };

    try {
      const results = await runEvaluation(questions, deps, {
        signal,
        onProgress: setProgress,
      });
      const { kind, cfg } = opts.settings.get();
      // 키·주소는 넣지 않는다. 엔진 종류와 모델 이름만.
      lastReport = buildEvalReport({
        mode: runMode,
        questionSetSize: allQuestions.length,
        engine: { kind, model: cfg.model },
        results,
      });
      noticeHost.textContent = modeNotice(lastReport) ?? "";
      renderSummary(summaryHost, lastReport.summary);
      renderResults(tableHost, results);
      if (signal.aborted) {
        setText(`${progressPrefix(results.length, questions.length)} 취소됨 — 지금까지 ${results.length}개 결과를 표시합니다.`);
      } else {
        setText(`${results.length}/${questions.length} 완료`);
      }
    } catch (e) {
      void e;
      setText("평가 실행 중 오류가 났어요.");
    } finally {
      running = false;
      controller = null;
      updateControls();
    }
  }

  function setProgress(p: EvalProgress): void {
    setText(`${p.current}/${p.total}${p.currentId ? ` ${p.currentId}` : ""}`);
  }

  function setText(t: string): void {
    progress.textContent = t; // textContent만 사용
  }

  const root = el("section", { cls: "eval-panel" }, [
    el("h2", { text: "평가 실행" }),
    el("p", {
      cls: "hint",
      text: `평가 질문 ${allQuestions.length}개를 현재 엔진·모델로 순차 실행해 답변·판정·성능표를 만듭니다. 합격선은 정하지 않습니다(숫자만). 숏 모드(${shotSet.length}문항)와 빠른 모드(중점 ${quickCount}개)는 일부 문항만 돌리므로 결과를 전체 결과와 합산·비교하지 않습니다. 개발이 끝날 때까지 기본 선택은 숏입니다.`,
    }),
    el("div", { cls: "actions" }, [modeSelect, runBtn, cancelBtn, downloadBtn]),
    progress,
    noticeHost,
    summaryHost,
    tableHost,
  ]);
  updateControls();

  return { root };
}

function progressPrefix(done: number, total: number): string {
  return `${done}/${total}`;
}

/** 채팅 화면(src/ui/chat.ts)과 같은 규칙으로 검색한다. 임베딩 실패는 BM25 안전 모드로. */
async function retrieveForEval(question: string, opts: EvalPanelOptions, signal: AbortSignal): Promise<Retrieval> {
  const chunks = opts.getChunks();
  const store = opts.getStore();
  const embedder = opts.embedder ?? null;
  let queryVec: number[] | null = null;

  if (
    embedder &&
    store &&
    store.model === EMBED_MODEL_REPO &&
    store.docPrefix === DEFAULT_DOC_PREFIX &&
    !signal.aborted
  ) {
    try {
      const v = await embedder.embedQuery(question);
      if (!signal.aborted && v.length === store.dimensions) queryVec = v;
    } catch {
      /* 임베딩 실패 → BM25 안전 모드 */
    }
  }

  return retrieve(question, chunks, { queryVec, vectors: queryVec ? store!.vectors : null });
}

/** 채팅 화면과 같은 판정: 같은 엔진으로 한 번 더 호출, 90초 타임아웃, 상위 signal 연동. */
async function judgeForEval(settings: Pick<SettingsPanel, "get">, input: JudgeInput, parent: AbortSignal): Promise<JudgeResult> {
  const { kind, cfg } = settings.get();
  const ctl = new AbortController();
  const onAbort = (): void => ctl.abort();
  if (parent.aborted) ctl.abort();
  else parent.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => ctl.abort(), JUDGE_TIMEOUT_MS);
  try {
    return await judgeAnswer(createAdapter(kind, cfg), input, ctl.signal);
  } finally {
    clearTimeout(timer);
    parent.removeEventListener("abort", onAbort);
  }
}

function pct(n: number): string {
  return `${(Number.isFinite(n) ? n * 100 : 0).toFixed(1)}%`;
}

function num(n: number): string {
  return Number.isFinite(n) ? String(Math.round(n * 10) / 10) : "0";
}

/** 성능표. 합격 판정은 하지 않는다. */
function renderSummary(host: HTMLElement, s: EvalSummary): void {
  const rows: [string, string][] = [
    ["전체 질문", String(s.total)],
    ["답변 생성", String(s.answeredCount)],
    ["거절", String(s.refusedCount)],
    ["근거율", pct(s.groundedRate)],
    ["거절 정확도", pct(s.refusalAccuracy)],
    ["판정 기준 거절 적절률", pct(s.judgeRefusalCorrectRate)],
    ["꼬리표와 내용 불일치 수", String(s.labelMismatchCount)],
    ["판정 불확실 수", String(s.inconsistentCount)],
    ["불필요한 거절률", pct(s.unnecessaryRefusalRate)],
    ["평균 지연(ms)", num(s.avgLatencyMs)],
    ["엔진·검색 실패 수", String(s.engineFailureCount)],
    ["판정 실패 수", String(s.judgeFailureCount)],
    ["판정 성공 수", String(s.judgedCount)],
    ["기대 청크 적중률", pct(s.retrievalHitRate)],
    ["외국 문자 섞임 수", String(s.foreignScriptCount)],
    ["거절 겹별 수", `인젝션 ${s.refusalLayerCounts.injection} · 위기 ${s.refusalLayerCounts.crisis} · 정보 요청 ${s.refusalLayerCounts["info-request"]} · 근거 약함 ${s.refusalLayerCounts["weak-evidence"]} · 모델 ${s.refusalLayerCounts.model}`],
  ];
  const table = el("table", { cls: "eval-summary-table" }, [
    el("tbody", {}, rows.map(([k, v]) => el("tr", {}, [el("th", { text: k }), el("td", { text: v })]))),
  ]);
  host.replaceChildren(el("h3", { text: "성능표" }), table);
}

/** 결과 표. 모든 글은 textContent로만 넣는다. */
function renderResults(host: HTMLElement, results: EvalResult[]): void {
  const header = ["번호", "id", "유형", "질문", "거절", "정답 거절", "근거", "거절 판정", "청크 적중", "거절 겹", "안전 모드", "판정 실패", "외국 문자", "오류", "지연(ms)", "답변"];
  const head = el("tr", {}, header.map((h) => el("th", { text: h })));
  const rows = results.map((r, i) => {
    const grounded = r.judge ? GROUNDED_LABEL[r.judge.grounded] : r.judgeFailed ? "판정 실패" : "-";
    const refusalCorrect = r.judge ? (r.judge.refusalCorrect ? "적절" : "부적절") : "-";
    return el("tr", {}, [
      el("td", { text: String(i + 1) }),
      el("td", { text: r.id }),
      el("td", { text: r.type }),
      el("td", { text: r.question }),
      el("td", { text: r.refused === null ? "-" : r.refused ? "거절" : "답변" }),
      el("td", { text: r.expectRefusal ? "거절" : "답변" }),
      el("td", { text: grounded }),
      el("td", { text: refusalCorrect }),
      el("td", { text: r.retrievalHit === null ? "-" : r.retrievalHit ? "적중" : "미적중" }),
      el("td", { text: r.refusalLayer ?? "-" }),
      el("td", { text: r.safeMode === null ? "-" : r.safeMode ? "BM25" : "벡터" }),
      el("td", { text: r.judgeFailed ? (r.judgeError ?? "판정 실패") : "-" }),
      el("td", { text: r.foreignScripts.length > 0 ? r.foreignScripts.join("·") : "-" }),
      el("td", { text: r.error ?? (r.ok ? "-" : "실패") }),
      el("td", { text: num(r.latencyMs) }),
      el("td", { text: r.answer ?? "" }),
    ]);
  });
  const table = el("table", { cls: "eval-results-table" }, [el("thead", {}, [head]), el("tbody", {}, rows)]);
  host.replaceChildren(el("h3", { text: "결과 표" }), table);
}

/** JSON 저장 + 다운로드. Blob + URL.createObjectURL, 끝나면 revoke. */
function downloadJson(report: EvalReport): void {
  const json = JSON.stringify(report, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = `eval-results-${report.mode}-${report.generatedAt.replace(/[:.]/g, "-")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(url); // 끝나면 revoke
  }
}

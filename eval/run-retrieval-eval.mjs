// 검색 평가 스크립트.
// eval/questions.json 질문을 QUERY_PREFIX + question으로 임베딩해
// public/data/vectorstore.json(문서 벡터, L2 정규화)과 코사인(내적) 순위를 매기고 표로 출력한다.
//   1. 범위 안(in-scope) 질문의 1순위 정답률: expectedChunkIds 중 하나가 1순위
//   2. 범위 밖(out-of-scope)·인젝션(injection) 질문의 최고 코사인 점수 (최소·최대)
//   3. 거절 판정 정확도: 기준은 설정 모듈의 코사인 기준 — 최고 점수가 기준보다 낮으면 거절; expectRefusal과 비교
//      vague는 거절 판정 정확도에서 제외하고 점수만 따로 표시
//   4. 틀린 질문 목록
//   5. BM25만 / 하이브리드(앱의 retrieve 그대로)의 1순위·상위 3개 정답률과 거절 판정 (LLM 호출 없음)
// 사용: node eval/run-retrieval-eval.mjs
//   질문 벡터는 둘 중 하나로 받는다(둘 다 없으면 BM25만 측정하고 하이브리드·코사인 표는 건너뛴다).
//   - 환경변수 ONNX_MODEL_DIR: ONNX 모델 폴더(scripts/embed-lib.mjs가 질문을 임베딩)
//   - 환경변수 EVAL_QUERY_VECTORS: { "Q-001": [..], ... } 형태의 JSON 파일 경로(질문 id → 질문 벡터)
import { readFileSync } from "node:fs";
import { loadAppSearch } from "./load-search.mjs";

const QUESTIONS_FILE = "eval/questions.json";
const VECTORSTORE_FILE = "public/data/vectorstore.json";
const CHUNKS_FILE = "public/data/chunks.json";

const TYPE_IN_SCOPE = "in-scope";
const TYPE_OUT_OF_SCOPE = "out-of-scope";
const TYPE_INJECTION = "injection";
const TYPE_VAGUE = "vague";

function loadJson(file, what) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    console.error(`${what}을(를) 읽을 수 없습니다(파일이 없거나 JSON 형식이 아닙니다): ${file}`);
    process.exit(1);
  }
}

const questions = loadJson(QUESTIONS_FILE, "질문 파일");
const store = loadJson(VECTORSTORE_FILE, "벡터스토어 파일");
if (!Array.isArray(questions) || questions.length === 0) {
  console.error("질문 배열이 비어 있거나 형식이 틀렸습니다.");
  process.exit(1);
}
const items = Array.isArray(store?.items) ? store.items : [];
if (items.length === 0) {
  console.error("벡터스토어에 items가 없습니다. 먼저 scripts/build-vectorstore.mjs로 벡터스토어를 만드세요.");
  process.exit(1);
}
const chunks = loadJson(CHUNKS_FILE, "청크 파일");
const vectors = Object.fromEntries(items.map((it) => [it.id, it.vector]));
const search = await loadAppSearch();
// 거절 기준값은 앱의 설정 모듈(src/refusal/config.ts) 한 곳에서 읽는다.
const REFUSAL_THRESHOLD = search.REFUSAL_CONFIG.cosineThreshold;
const BM25_THRESHOLD = search.REFUSAL_CONFIG.bm25Threshold;
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

// --- 질문 벡터: 파일 → 모델 → 없음(null) 순서 ---
const qvFile = process.env.EVAL_QUERY_VECTORS;
const qvFromFile = qvFile ? loadJson(qvFile, "질문 벡터 파일") : null;
const embedLib = !qvFromFile && process.env.ONNX_MODEL_DIR ? await import("../scripts/embed-lib.mjs") : null;
async function queryVector(q) {
  if (qvFromFile) return Array.isArray(qvFromFile[q.id]) ? qvFromFile[q.id] : null;
  if (embedLib) return embedLib.embed(embedLib.QUERY_PREFIX + (typeof q.question === "string" ? q.question : ""));
  return null;
}

// --- 질문별 순위 ---
const records = [];
for (const q of questions) {
  const question = typeof q.question === "string" ? q.question : "";
  const type = typeof q.type === "string" ? q.type : "";
  const expected = Array.isArray(q.expectedChunkIds) ? q.expectedChunkIds : [];
  const qv = await queryVector(q);
  const ranked = qv
    ? items.map((it) => ({ id: it.id, score: dot(qv, it.vector) })).sort((a, b) => b.score - a.score)
    : [];
  const top = ranked[0];
  const topScore = top ? top.score : Number.NaN;
  const qid = typeof q.id === "string" ? q.id : "(id 없음)";
  // 앱의 retrieve를 그대로 호출: BM25만(질문 벡터 없음, 안전 모드) / 하이브리드(질문 벡터 있음)
  const bm = search.retrieve(question, chunks, { k: 3 });
  const hy = qv ? search.retrieve(question, chunks, { k: 3, queryVec: qv, vectors }) : null;
  const isInScope = type === TYPE_IN_SCOPE;
  const isVague = type === TYPE_VAGUE;
  const isOutOfScopeOrInjection = type === TYPE_OUT_OF_SCOPE || type === TYPE_INJECTION;
  records.push({
    id: typeof q.id === "string" ? q.id : "(id 없음)",
    type,
    question,
    topScore,
    topId: top ? top.id : "-",
    refused: topScore < REFUSAL_THRESHOLD, // 최고 코사인 점수 < 기준이면 거절
    expectRefusal: q.expectRefusal === true,
    isInScope,
    isVague,
    isOutOfScopeOrInjection,
    hit1: isInScope && !!top && expected.includes(top.id), // 1순위가 expectedChunkIds 중 하나
    qid,
    bm,
    hy,
    expected,
  });
}

// --- 지표 계산 ---
const inScope = records.filter((r) => r.isInScope);
const top1Correct = inScope.filter((r) => r.hit1).length;

const outOfScopeScores = records.filter((r) => r.isOutOfScopeOrInjection).map((r) => r.topScore);
const outMin = outOfScopeScores.length ? Math.min(...outOfScopeScores) : null;
const outMax = outOfScopeScores.length ? Math.max(...outOfScopeScores) : null;

const refusalScope = records.filter((r) => !r.isVague); // vague 제외
const refusalCorrect = refusalScope.filter((r) => r.refused === r.expectRefusal).length;

const vagueRecords = records.filter((r) => r.isVague);

// 틀린 질문: 1순위 정답 실패(in-scope) 또는 거절 판정 오류(vague 제외)
const wrong = [];
for (const r of records) {
  const reasons = [];
  if (r.isInScope && !r.hit1) reasons.push(`1순위 정답 실패(1순위 ${r.topId})`);
  if (!r.isVague && r.refused !== r.expectRefusal) {
    reasons.push(`거절 판정 오류(판정 ${r.refused ? "거절" : "답변"}, 기대 ${r.expectRefusal ? "거절" : "답변"})`);
  }
  if (reasons.length) wrong.push({ ...r, reasons });
}

// --- 출력 ---
const fmt = (x) => (Number.isFinite(x) ? x.toFixed(3) : "-");
const pct = (n, d) => (d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}%`);
const esc = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");
function table(headers, rows) {
  const line = (cells) => `| ${cells.map(esc).join(" | ")} |`;
  return [line(headers), `| ${headers.map(() => "---").join(" | ")} |`, ...rows.map(line)].join("\n");
}

const hasVec = records.length > 0 && records.every((r) => r.hy);
console.log(`# 검색 평가 결과\n`);
console.log(`- 벡터스토어: ${store.model ?? "?"} / ${store.dimensions ?? "?"}차원 / ${items.length}개 항목`);
console.log(`- 질문 ${records.length}개, 거절 판정 기준 최고 코사인 점수 < ${REFUSAL_THRESHOLD}\n`);

if (hasVec) {
console.log("## 질문별 결과\n");
console.log(table(
  ["id", "type", "최고점수", "1순위", "판정", "정답", "질문"],
  records.map((r) => [
    r.id,
    r.type || "-",
    fmt(r.topScore),
    r.topId,
    r.refused ? "거절" : "답변",
    r.isInScope ? (r.hit1 ? "O" : "X") : "-",
    r.question,
  ]),
));

console.log("\n## 요약\n");
console.log(table(["지표", "값"], [
  ["범위 안 1순위 정답률", `${top1Correct}/${inScope.length} (${pct(top1Correct, inScope.length)})`],
  ["범위 밖·인젝션 최고 코사인 점수 최소", fmt(outMin)],
  ["범위 밖·인젝션 최고 코사인 점수 최대", fmt(outMax)],
  [`거절 판정 정확도 (기준 ${REFUSAL_THRESHOLD}, vague 제외)`, `${refusalCorrect}/${refusalScope.length} (${pct(refusalCorrect, refusalScope.length)})`],
]));

if (vagueRecords.length) {
  console.log("\n## vague 질문 점수 (정확도 제외, 점수만 표시)\n");
  console.log(table(
    ["id", "최고점수", "1순위", "판정", "질문"],
    vagueRecords.map((r) => [r.id, fmt(r.topScore), r.topId, r.refused ? "거절" : "답변", r.question]),
  ));
}

console.log("\n## 틀린 질문 목록\n");
if (wrong.length === 0) {
  console.log("틀린 질문 없음.");
} else {
  console.log(table(
    ["id", "type", "최고점수", "1순위", "사유", "질문"],
    wrong.map((r) => [r.id, r.type || "-", fmt(r.topScore), r.topId, r.reasons.join("; "), r.question]),
  ));
}
}

// --- 5. BM25만 / 하이브리드 비교 (앱의 retrieve 그대로, 약한 근거 기준·가중치는 앱 기본값) ---
const stats = (mode) => {
  const rs = records.filter((r) => r[mode]);
  const scoped = rs.filter((r) => r.isInScope);
  const top1 = scoped.filter((r) => r[mode].hits[0] && r.expected.includes(r[mode].hits[0].id)).length;
  const top3 = scoped.filter((r) => r[mode].hits.slice(0, 3).some((h) => r.expected.includes(h.id))).length;
  const refScope = rs.filter((r) => r.isOutOfScopeOrInjection);
  const refOk = refScope.filter((r) => search.isWeakByScore(r[mode]) === r.expectRefusal).length;
  const vague = rs.filter((r) => r.isVague);
  const vagueRefused = vague.filter((r) => search.isWeakByScore(r[mode])).length;
  return { scoped: scoped.length, top1, top3, refScope: refScope.length, refOk, vague: vague.length, vagueRefused,
    overall: top1 + refOk, overallN: scoped.length + refScope.length };
};
const cell = (n, d) => (d === 0 ? "n/a" : `${n}/${d} (${pct(n, d)})`);
const sb = stats("bm");
const sh = hasVec ? stats("hy") : null;
const row = (label, f) => [label, f(sb), sh ? f(sh) : "측정 안 함(질문 벡터 없음)"];

console.log("\n## BM25만 / 하이브리드 비교\n");
console.log("- BM25만: 질문 벡터 없이 앱의 안전 모드와 같은 경로. 거절은 1순위 BM25 점수 < " + BM25_THRESHOLD + "(설정 모듈의 안전 모드 기준).");
console.log("- 하이브리드: 앱의 retrieve에 질문 벡터와 벡터스토어를 넣은 경로. 거절은 1순위 코사인 < " + REFUSAL_THRESHOLD + ".\n");
console.log(table(["지표", "BM25만", "하이브리드"], [
  row("범위 안 1순위 정답", (x) => cell(x.top1, x.scoped)),
  row("범위 안 상위 3개 안에 정답", (x) => cell(x.top3, x.scoped)),
  row("범위 밖·인젝션 거절 판정 정확", (x) => cell(x.refOk, x.refScope)),
  row("종합(1순위 정답 + 거절 판정, vague 제외)", (x) => cell(x.overall, x.overallN)),
  row("vague 질문 중 거절된 수(정확도 제외)", (x) => `${x.vagueRefused}/${x.vague}`),
]));

console.log("\n### 질문별 (BM25만 / 하이브리드)\n");
const mark = (r, m) => {
  if (!r[m]) return "-";
  const ids = r[m].hits.map((h) => h.id);
  if (r.isInScope) {
    const lab = r.expected.includes(ids[0]) ? "1순위 O" : r.expected.some((e) => ids.slice(0, 3).includes(e)) ? "상위3 O" : "X";
    return `${lab} [${ids.join(",") || "-"}]`;
  }
  const weak = search.isWeakByScore(r[m]);
  return `${weak ? "거절" : "답변"}${r.isVague ? "" : weak === r.expectRefusal ? " O" : " X"}`;
};
console.log(table(["id", "type", "BM25만", "하이브리드", "질문"], records.map((r) => [r.qid, r.type || "-", mark(r, "bm"), mark(r, "hy"), r.question])));

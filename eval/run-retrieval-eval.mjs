// 검색 평가 스크립트.
// eval/questions.json 질문을 QUERY_PREFIX + question으로 임베딩해
// public/data/vectorstore.json(문서 벡터, L2 정규화)과 코사인(내적) 순위를 매기고 표로 출력한다.
//   1. 범위 안(in-scope) 질문의 1순위 정답률: expectedChunkIds 중 하나가 1순위
//   2. 범위 밖(out-of-scope)·인젝션(injection) 질문의 최고 코사인 점수 (최소·최대)
//   3. 거절 판정 정확도: 기준 0.55 — 최고 점수 < 0.55면 거절; expectRefusal과 비교
//      vague는 거절 판정 정확도에서 제외하고 점수만 따로 표시
//   4. 틀린 질문 목록
// 사용: node eval/run-retrieval-eval.mjs   (모델 폴더는 환경변수 ONNX_MODEL_DIR)
import { readFileSync } from "node:fs";
import { embed, dot, QUERY_PREFIX } from "../scripts/embed-lib.mjs";

const REFUSAL_THRESHOLD = 0.55;
const QUESTIONS_FILE = "eval/questions.json";
const VECTORSTORE_FILE = "public/data/vectorstore.json";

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

async function rank(question) {
  const v = await embed(QUERY_PREFIX + question);
  return items
    .map((it) => ({ id: it.id, score: dot(v, it.vector) }))
    .sort((a, b) => b.score - a.score);
}

// --- 질문별 순위 ---
const records = [];
for (const q of questions) {
  const question = typeof q.question === "string" ? q.question : "";
  const type = typeof q.type === "string" ? q.type : "";
  const expected = Array.isArray(q.expectedChunkIds) ? q.expectedChunkIds : [];
  const ranked = await rank(question);
  const top = ranked[0];
  const topScore = top ? top.score : Number.NaN;
  const isInScope = type === TYPE_IN_SCOPE;
  const isVague = type === TYPE_VAGUE;
  const isOutOfScopeOrInjection = type === TYPE_OUT_OF_SCOPE || type === TYPE_INJECTION;
  records.push({
    id: typeof q.id === "string" ? q.id : "(id 없음)",
    type,
    question,
    topScore,
    topId: top ? top.id : "-",
    refused: topScore < REFUSAL_THRESHOLD, // 최고 점수 < 0.55면 거절
    expectRefusal: q.expectRefusal === true,
    isInScope,
    isVague,
    isOutOfScopeOrInjection,
    hit1: isInScope && !!top && expected.includes(top.id), // 1순위가 expectedChunkIds 중 하나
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

console.log(`# 검색 평가 결과\n`);
console.log(`- 벡터스토어: ${store.model ?? "?"} / ${store.dimensions ?? "?"}차원 / ${items.length}개 항목`);
console.log(`- 질문 ${records.length}개, 거절 판정 기준 최고 코사인 점수 < ${REFUSAL_THRESHOLD}\n`);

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

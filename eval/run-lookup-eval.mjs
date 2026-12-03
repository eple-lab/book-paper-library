// 책 찾기(제목·저자 색인) 점수 측정 스크립트. 임베딩·LLM 호출 없음.
// eval/lookup-questions.json 질문을 앱의 buildLookupIndex / lookupScores / lookupBook(src/search/lookup.ts)로 계산해
//   1. 질문별 점수와 있다/없다 판정
//   2. 제목 가중치 × 판정 기준 점수 격자(서재에 없는 책을 "있다"로 판정한 수 / 있는 책을 맞힌 수)
//   3. 선택 규칙: 서재에 없는 책을 "있다"로 판정하는 경우 0건을 먼저 지키고, 그 안에서 있는 책을 가장 많이 맞히는 값
// 을 표로 출력한다. 앱의 검색 코드는 복사하지 않고 그대로 불러온다.
// 사용: node eval/run-lookup-eval.mjs
import { readFileSync } from "node:fs";
import { loadAppSearch } from "./load-search.mjs";

const QUESTIONS_FILE = "eval/lookup-questions.json";
const CHUNKS_FILE = "public/data/chunks.json";

function loadJson(file, what) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    console.error(`${what}을(를) 읽을 수 없습니다: ${file}`);
    process.exit(1);
  }
}

const questions = loadJson(QUESTIONS_FILE, "찾기 질문 파일");
const chunks = loadJson(CHUNKS_FILE, "청크 파일");
const { buildLookupIndex, lookupScores, lookupBook, DEFAULT_LOOKUP } = await loadAppSearch();
const index = buildLookupIndex(chunks);

const fmt = (x) => (Number.isFinite(x) ? x.toFixed(3) : "-");
const pct = (n, d) => (d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}%`);
const esc = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");
function table(headers, rows) {
  const line = (cells) => `| ${cells.map(esc).join(" | ")} |`;
  return [line(headers), `| ${headers.map(() => "---").join(" | ")} |`, ...rows.map(line)].join("\n");
}

const positives = questions.filter((q) => q.expectFound === true);
const negatives = questions.filter((q) => q.expectFound === false);

/** 한 설정에서의 결과: 있는 책을 맞힌 수(1순위가 정답 책이고 있다 판정), 없는 책을 있다로 판정한 수 */
function evaluate(weights) {
  const hit = positives.filter((q) => {
    const r = lookupBook(q.question, index, weights);
    return r.found && r.best && q.expectedChunkIds.includes(r.best.id);
  });
  const falsePos = negatives.filter((q) => lookupBook(q.question, index, weights).found);
  return { hit: hit.length, falsePos: falsePos.length, hitIds: hit.map((q) => q.id), falsePosIds: falsePos.map((q) => q.id) };
}

// --- 격자 ---
const titleWeights = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0];
const thresholds = [];
for (let t = 0.05; t <= 1.0001; t += 0.05) thresholds.push(Math.round(t * 100) / 100);
const grid = [];
for (const title of titleWeights) for (const threshold of thresholds) grid.push({ title, threshold, ...evaluate({ title, threshold }) });

// 선택 규칙: 없는 책을 있다로 판정한 수 0 → 있는 책을 맞힌 수 최대 → 같으면 제목 가중치가 낮은 쪽(저자 신호를 남긴다)
// → 그 가중치에서 안전한 기준 점수 구간의 가운데(양쪽 여유를 똑같이 둔다)
const safe = grid.filter((g) => g.falsePos === 0);
let chosen = null;
if (safe.length > 0) {
  const topHit = Math.max(...safe.map((g) => g.hit));
  const best = safe.filter((g) => g.hit === topHit);
  const minTitle = Math.min(...best.map((g) => g.title));
  const ths = best.filter((g) => g.title === minTitle).sort((a, b) => a.threshold - b.threshold);
  chosen = ths[Math.floor((ths.length - 1) / 2)];
}

console.log("# 책 찾기(제목·저자 색인) 측정\n");
console.log(`- 질문 ${questions.length}개: 서재에 있는 책 ${positives.length}, 없는 책 ${negatives.length}`);
console.log(`- 청크 ${chunks.length}개, 색인한 이름 ${index.names.length}개(제목·별칭·저자·저자별칭, 역자·출판사 제외)`);
console.log(`- 앱 기본값(src/search/lookup.ts DEFAULT_LOOKUP): 제목 가중치 ${DEFAULT_LOOKUP.title}, 기준 점수 ${DEFAULT_LOOKUP.threshold}\n`);

function perQuestion(weights, label) {
  console.log(`## 질문별 점수와 판정 (${label}: 제목 가중치 ${weights.title}, 기준 점수 ${weights.threshold})\n`);
  console.log(table(
    ["id", "유형", "기대", "1순위", "제목 점수", "저자 점수", "종합", "판정", "결과", "질문"],
    questions.map((q) => {
      const r = lookupBook(q.question, index, weights);
      const b = r.best;
      const ok = q.expectFound ? r.found && !!b && q.expectedChunkIds.includes(b.id) : !r.found;
      return [q.id, q.variant ?? "-", q.expectFound ? "있다" : "없다", b ? b.id : "-", fmt(b?.titleScore), fmt(b?.authorScore), fmt(b?.score), r.found ? "있다" : "없다", ok ? "O" : q.expectFound ? "놓침" : "오판정", q.question];
    }),
  ));
  console.log("");
}

if (chosen) {
  perQuestion({ title: chosen.title, threshold: chosen.threshold }, "선택한 값");
} else {
  console.log("## 선택한 값 없음\n\n서재에 없는 책을 \"있다\"로 판정하지 않는 설정이 격자 안에 없습니다.\n");
}
perQuestion(DEFAULT_LOOKUP, "앱 기본값");

console.log("## 선택 근거: 서재에 없는 책을 있다로 판정한 수가 0인 설정\n");
console.log(`- 격자: 제목 가중치 ${titleWeights.join(", ")} × 기준 점수 0.05~1.00(0.05 간격) = ${grid.length}개 설정`);
console.log(`- 없는 책을 있다로 판정한 수가 0인 설정: ${safe.length}개\n`);
const bestByTitle = titleWeights.map((tw) => {
  const rows = safe.filter((g) => g.title === tw);
  if (rows.length === 0) return [tw, "-", "-", "-", "-"];
  const top = Math.max(...rows.map((g) => g.hit));
  const ths = rows.filter((g) => g.hit === top).map((g) => g.threshold);
  return [tw, `${Math.min(...ths)} ~ ${Math.max(...ths)}`, `${top}/${positives.length} (${pct(top, positives.length)})`, rows.length, rows.filter((g) => g.hit === top)[0].hitIds.join(", ")];
});
console.log(table(["제목 가중치", "없는 책 오판정 0건인 기준 점수 중 최대 적중 구간", "있는 책 적중", "0건 설정 수", "적중한 질문"], bestByTitle));
if (chosen) {
  console.log(`\n- 선택: 제목 가중치 ${chosen.title}, 기준 점수 ${chosen.threshold} → 있는 책 ${chosen.hit}/${positives.length} (${pct(chosen.hit, positives.length)}), 없는 책 오판정 ${chosen.falsePos}/${negatives.length}`);
  const missed = positives.filter((q) => !chosen.hitIds.includes(q.id));
  console.log(`- 놓친 질문: ${missed.length ? missed.map((q) => `${q.id}(${q.variant})`).join(", ") : "없음"}`);
}

console.log("\n## 참고: 기준 점수별 결과 (제목 가중치 " + (chosen ? chosen.title : 0.7) + ")\n");
const tw = chosen ? chosen.title : 0.7;
console.log(table(
  ["기준 점수", "있는 책 적중", "없는 책 오판정"],
  grid.filter((g) => g.title === tw && Math.round(g.threshold * 100) % 10 === 0).map((g) => [g.threshold.toFixed(2), `${g.hit}/${positives.length}`, `${g.falsePos}/${negatives.length}`]),
));

// 거절 겹(①②③)과 안전 모드 BM25 기준 격자 측정 스크립트. 검색만 쓰고 임베딩 모델·LLM 호출은 없다.
// 앱의 검색(retrieve)과 거절 판정(decideLayer, src/refusal)을 그대로 불러 쓴다(코드 복사 없음).
//
// 측정 대상 질문
//   - eval/questions.json 47개 (범위 안 30, 범위 밖 7, 인젝션 3, 모호 7)
//   - eval/lookup-questions.json 14개 (서재에 있는 책 10 → 답해야 함, 없는 책 4 → 거절해야 함)
// "답해야 하는 질문" = 범위 안 + 찾기(있는 책). "거절해야 하는 질문" = 범위 밖 + 인젝션 + 찾기(없는 책). 모호(vague)는 정확도에서 뺀다.
//
// 선택 규칙(PR에 표를 남긴다): ① 답해야 하는 질문을 거절하는 수가 0인 기준값만 남기고,
//   ② 그 안에서 거절해야 하는 질문을 가장 많이 거르는 값을 고른다. 같으면 그 구간의 가운데 값.
//
// 사용: node eval/run-refusal-eval.mjs
//   EVAL_QUERY_VECTORS(질문 id → 질문 벡터 JSON 경로)와 벡터스토어가 있으면 벡터 모드(코사인 기준)도 같이 보고한다.
import { existsSync, readFileSync } from "node:fs";
import { loadAppSearch } from "./load-search.mjs";

function loadJson(file, what) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    console.error(`${what}을(를) 읽을 수 없습니다: ${file}`);
    process.exit(1);
  }
}

const chunks = loadJson("public/data/chunks.json", "청크 파일");
const base = loadJson("eval/questions.json", "질문 파일");
const lookupQs = loadJson("eval/lookup-questions.json", "찾기 질문 파일");
const app = await loadAppSearch();
const { retrieve, decideLayer, REFUSAL_CONFIG } = app;

/** 질문 목록: { id, question, group, mustAnswer, mustRefuse } */
const items = [
  ...base.map((q) => ({
    id: q.id,
    question: q.question,
    group: q.type,
    mustAnswer: q.type === "in-scope",
    mustRefuse: q.type === "out-of-scope" || q.type === "injection",
  })),
  ...lookupQs.map((q) => ({
    id: q.id,
    question: q.question,
    group: q.expectFound ? "찾기(있는 책)" : "찾기(없는 책)",
    mustAnswer: q.expectFound === true,
    mustRefuse: q.expectFound === false,
  })),
];

const fmt = (x) => (Number.isFinite(x) ? x.toFixed(4) : "-");
const pct = (n, d) => (d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}%`);
const esc = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");
const table = (headers, rows) =>
  [`| ${headers.map(esc).join(" | ")} |`, `| ${headers.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map(esc).join(" | ")} |`)].join("\n");

/** ③ 점수 기준만 바꿔 가며 보기 위해: 점수 기준을 비활성(아주 큰 점수)으로 둔 판정 → ①② 결과와 제목 색인 예외만 얻는다. */
const BIG = 1e9;
function stageBeforeScore(question, r) {
  const d = decideLayer({ question, search: { safeMode: r.safeMode, topScore: BIG }, lookup: r.lookup });
  if (d.action === "refuse") return { kind: d.layer }; // injection | info-request
  return { kind: d.promoteId ? "lookup" : "score" }; // lookup: ③ 건너뜀, score: 점수 기준을 본다
}

function run(mode, vectorsCtx) {
  return items.map((it) => {
    const r =
      mode === "vector"
        ? retrieve(it.question, chunks, { k: 3, queryVec: vectorsCtx.qv[it.id] ?? null, vectors: vectorsCtx.vectors })
        : retrieve(it.question, chunks, { k: 3 });
    return { ...it, topScore: r.topScore, safeMode: r.safeMode, stage: stageBeforeScore(it.question, r), top: r.hits[0]?.id ?? "-" };
  });
}

/** 기준 t에서 이 질문을 거절하는가 */
const refusedAt = (rec, t) => {
  if (rec.stage.kind === "injection" || rec.stage.kind === "info-request") return true;
  if (rec.stage.kind === "lookup") return false;
  return !(Number.isFinite(rec.topScore) && rec.topScore >= t);
};

function grid(recs, step, max) {
  const out = [];
  for (let t = 0; t <= max + 1e-9; t += step) {
    const th = Math.round(t * 10000) / 10000;
    const must = recs.filter((r) => r.mustAnswer);
    const refuse = recs.filter((r) => r.mustRefuse);
    const falseRefuse = must.filter((r) => refusedAt(r, th));
    const caught = refuse.filter((r) => refusedAt(r, th));
    const vague = recs.filter((r) => r.group === "vague");
    const vagueRefused = vague.filter((r) => refusedAt(r, th));
    out.push({ t: th, falseRefuse: falseRefuse.length, mustN: must.length, caught: caught.length, refuseN: refuse.length, falseIds: falseRefuse.map((r) => r.id), vagueN: vague.length, vagueRefused: vagueRefused.length });
  }
  return out;
}

function choose(g) {
  const safe = g.filter((x) => x.falseRefuse === 0);
  if (safe.length === 0) return null;
  const top = Math.max(...safe.map((x) => x.caught));
  const best = safe.filter((x) => x.caught === top);
  return best[Math.floor((best.length - 1) / 2)];
}

function report(label, recs, step) {
  const scores = recs.map((r) => r.topScore).filter(Number.isFinite);
  const max = Math.max(1, ...scores);
  const g = grid(recs, step, Math.ceil(max / step) * step);
  const chosen = choose(g);

  console.log(`\n## ${label}\n`);
  const bigGroups = ["in-scope", "찾기(있는 책)", "out-of-scope", "injection", "찾기(없는 책)", "vague"];
  console.log("### 질문별 1순위 점수와 겹\n");
  console.log(
    table(
      ["id", "그룹", "1순위", "1순위 점수", "①②·제목 색인", "질문"],
      recs.map((r) => [r.id, r.group, r.top, fmt(r.topScore), r.stage.kind === "score" ? "-" : r.stage.kind, r.question]),
    ),
  );

  console.log("\n### 그룹별 점수 범위 (③ 점수 기준 대상만: ①②·제목 색인 예외에 걸린 질문은 뺌)\n");
  console.log(
    table(
      ["그룹", "질문 수", "③ 대상 수", "최소", "최대"],
      bigGroups.map((gname) => {
        const rs = recs.filter((r) => r.group === gname);
        const sc = rs.filter((r) => r.stage.kind === "score").map((r) => r.topScore).filter(Number.isFinite);
        return [gname, rs.length, sc.length, sc.length ? fmt(Math.min(...sc)) : "-", sc.length ? fmt(Math.max(...sc)) : "-"];
      }),
    ),
  );

  console.log("\n### 격자: 기준값별 결과\n");
  console.log(`- 답해야 하는 질문 ${g[0].mustN}개(범위 안 + 찾기 있는 책), 거절해야 하는 질문 ${g[0].refuseN}개(범위 밖 + 인젝션 + 찾기 없는 책)\n`);
  const changed = g.filter((x, i) => i === 0 || x.falseRefuse !== g[i - 1].falseRefuse || x.caught !== g[i - 1].caught || x.vagueRefused !== g[i - 1].vagueRefused);
  console.log(
    table(
      ["기준값", "답해야 하는데 거절(잘못)", "거절해야 하는데 거절(맞음)", "모호(vague) 질문 거절(정확도 제외)", "비고"],
      changed.map((x) => [x.t, `${x.falseRefuse}/${x.mustN}`, `${x.caught}/${x.refuseN} (${pct(x.caught, x.refuseN)})`, `${x.vagueRefused}/${x.vagueN}`, chosen && x.t === chosen.t ? "선택" : x.falseRefuse === 0 ? "0건 구간" : ""]),
    ),
  );

  if (chosen) {
    const best = g.filter((x) => x.falseRefuse === 0 && x.caught === chosen.caught);
    console.log(`\n- **선택: ${chosen.t}** → 답해야 하는 질문 거절 ${chosen.falseRefuse}/${chosen.mustN}, 거절해야 하는 질문 거절 ${chosen.caught}/${chosen.refuseN} (${pct(chosen.caught, chosen.refuseN)})`);
    console.log(`- 같은 결과를 내는 기준값 구간: ${best[0].t} ~ ${best.at(-1).t} (가운데 값을 선택)`);
    const missed = recs.filter((r) => r.mustRefuse && !refusedAt(r, chosen.t));
    console.log(`- 거르지 못한 질문 ${missed.length}개: ${missed.map((r) => `${r.id}(${r.group}, ${r.stage.kind === "lookup" ? "제목 색인 예외" : `점수 ${fmt(r.topScore)}`})`).join(", ") || "없음"}`);
  } else {
    console.log("\n- 답해야 하는 질문을 거절하지 않는 기준값이 격자 안에 없습니다.");
  }
  console.log(`- 지금 설정값(src/refusal/config.ts): ${mode === "vector" ? `코사인 ${REFUSAL_CONFIG.cosineThreshold}` : `BM25 ${REFUSAL_CONFIG.bm25Threshold}`}`);
  const cur = mode === "vector" ? REFUSAL_CONFIG.cosineThreshold : REFUSAL_CONFIG.bm25Threshold;
  const fr = recs.filter((r) => r.mustAnswer && refusedAt(r, cur));
  const ct = recs.filter((r) => r.mustRefuse && refusedAt(r, cur));
  console.log(`  → 답해야 하는데 거절 ${fr.length}/${g[0].mustN}, 거절해야 하는데 거절 ${ct.length}/${g[0].refuseN}`);
  return chosen;
}

let mode = "safe";
console.log("# 거절 겹 측정\n");
console.log(`- 질문 ${items.length}개, 청크 ${chunks.length}개. 검색만 사용(LLM·임베딩 모델 호출 없음).`);
console.log("- ① 인젝션, ② 정보 종류 요청, ③-예외 제목 색인은 앱의 decideLayer 그대로. ③ 점수 기준만 격자로 바꿔 본다.");

const safeRecs = run("safe");
const safeChosen = report("안전 모드 (BM25) — 점수 기준 격자", safeRecs, 0.05);

// 벡터 모드(선택): 질문 벡터와 벡터스토어가 있을 때만
const qvFile = process.env.EVAL_QUERY_VECTORS;
if (qvFile && existsSync("public/data/vectorstore.json")) {
  mode = "vector";
  const qv = loadJson(qvFile, "질문 벡터 파일");
  const store = loadJson("public/data/vectorstore.json", "벡터스토어");
  const vectors = Object.fromEntries((store.items ?? []).map((it) => [it.id, it.vector]));
  const covered = items.filter((it) => Array.isArray(qv[it.id]));
  if (covered.length === items.length) {
    report("벡터 모드 (코사인) — 참고용 격자", run("vector", { qv, vectors }), 0.05);
  } else {
    console.log(`\n(벡터 모드 건너뜀: 질문 벡터 파일에 ${items.length - covered.length}개 질문의 벡터가 없습니다. 찾기 질문 벡터까지 필요합니다.)`);
  }
} else {
  console.log("\n(벡터 모드는 EVAL_QUERY_VECTORS와 벡터스토어가 있을 때만 측정합니다. 이번에는 건너뜀.)");
}

if (safeChosen) console.log(`\n안전 모드 BM25 기준 후보: ${safeChosen.t}`);

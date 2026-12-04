import { REFUSAL_CONFIG } from "../refusal/config";
import { DEFAULT_LOOKUP, buildLookupIndex, hybridSearch, lookupBook, vectorSearch } from "../search";
import type { LookupIndex } from "../search";
import type { Chunk, SearchHit } from "../types";

export interface Retrieval {
  hits: SearchHit[];
  chunks: Chunk[];
  safeMode: boolean;
  /**
   * 거절 ③(근거 약함) 판정에 쓰는 1순위 점수. 벡터 모드면 코사인 1순위, 안전 모드면 BM25 1순위.
   * 검색 결과가 없으면 null. 기준값은 src/refusal/config.ts 한 곳에만 있다.
   */
  topScore: number | null;
  /** 제목 색인(#41) 결과. found면 그 책을 hits·chunks의 1순위로 올려 두었다(method "title"). */
  lookup: { found: boolean; bestId: string | null };
}

/** 같은 자료 배열이면 제목 색인을 다시 만들지 않는다. */
const lookupIndexCache = new WeakMap<Chunk[], LookupIndex>();
function lookupIndexFor(all: Chunk[]): LookupIndex {
  let idx = lookupIndexCache.get(all);
  if (!idx) {
    idx = buildLookupIndex(all);
    lookupIndexCache.set(all, idx);
  }
  return idx;
}

/**
 * 질문 → 검색. 벡터가 없으면 BM25 안전 모드.
 * 거절 여부는 여기서 정하지 않는다(src/refusal의 decideLayer가 정한다). 여기서는 점수와 제목 색인 결과만 돌려준다.
 */
export function retrieve(
  question: string,
  all: Chunk[],
  opts: {
    k?: number;
    queryVec?: number[] | null;
    vectors?: Record<string, number[]> | null;
  } = {},
): Retrieval {
  const k = opts.k ?? 3;
  const { hits: found, safeMode } = hybridSearch(question, all, { k, queryVec: opts.queryVec, vectors: opts.vectors });
  const byId = new Map(all.map((c) => [c.id, c]));

  // ③ 판정용 1순위 점수: 벡터가 있으면 코사인, 안전 모드면 BM25 점수
  let topScore: number | null;
  if (!safeMode && opts.queryVec && opts.vectors) {
    const top = vectorSearch(opts.queryVec, opts.vectors, all, 1)[0];
    topScore = top ? top.score : null;
  } else {
    topScore = found.length > 0 ? found[0].score : null;
  }

  // 제목 색인이 "있다"고 하면 그 책을 근거 1순위로 올린다.
  const lk = lookupBook(question, lookupIndexFor(all), { ...DEFAULT_LOOKUP, threshold: REFUSAL_CONFIG.lookupThreshold });
  const bestId = lk.found && lk.best && byId.has(lk.best.id) ? lk.best.id : null;
  let hits = found;
  if (bestId && lk.best) {
    const c = byId.get(bestId) as Chunk;
    hits = [{ id: bestId, section: c.section, score: lk.best.score, method: "title" as const }, ...found.filter((h) => h.id !== bestId)].slice(0, Math.max(1, k));
  }
  const chunks = hits.map((h) => byId.get(h.id)).filter((c): c is Chunk => !!c);
  return { hits, chunks, safeMode, topScore, lookup: { found: bestId !== null, bestId } };
}

import type { Chunk, SearchHit } from "../types";
import { bm25Search, sortHits } from "./bm25";
import { vectorSearch } from "./cosine";

export interface HybridResult {
  hits: SearchHit[];
  /** 임베딩이 없어 BM25만 쓴 경우 true (안전 모드) */
  safeMode: boolean;
}

function normalize(hits: SearchHit[]): Map<string, number> {
  const max = hits.reduce((m, h) => Math.max(m, h.score), 0);
  const out = new Map<string, number>();
  for (const h of hits) out.set(h.id, max > 0 ? Math.max(0, h.score) / max : 0);
  return out;
}

/**
 * 코사인과 BM25를 가중합한다. 각 점수는 최댓값 기준 0~1로 정규화.
 * 가중치 기본값 vectorWeight 0.5는 임시값이다 [결정 필요].
 * 항목의 method는 두 점수 중 기여가 큰 쪽.
 */
export function hybridSearch(
  query: string,
  chunks: Chunk[],
  opts: { queryVec?: number[] | null; vectors?: Record<string, number[]> | null; k?: number; vectorWeight?: number } = {},
): HybridResult {
  const k = opts.k ?? 5;
  const w = Math.min(1, Math.max(0, opts.vectorWeight ?? 0.5));
  const bm = bm25Search(query, chunks, chunks.length);
  const hasVec = !!opts.queryVec && opts.queryVec.length > 0 && !!opts.vectors && Object.keys(opts.vectors).length > 0;
  if (!hasVec) return { hits: bm.slice(0, Math.max(0, k)), safeMode: true };

  const vec = vectorSearch(opts.queryVec!, opts.vectors!, chunks, chunks.length);
  const nb = normalize(bm);
  const nv = normalize(vec.map((h) => ({ ...h, score: Math.max(0, h.score) })));
  const out: SearchHit[] = [];
  for (const c of chunks) {
    const b = nb.get(c.id) ?? 0;
    const v = nv.get(c.id) ?? 0;
    const score = w * v + (1 - w) * b;
    if (score <= 0) continue;
    out.push({ id: c.id, section: c.section, score, method: w * v >= (1 - w) * b ? "vector" : "bm25" });
  }
  return { hits: sortHits(out).slice(0, Math.max(0, k)), safeMode: false };
}

import type { Chunk, SearchHit } from "../types";
import { COSINE_REFUSAL_THRESHOLD } from "../embedding/config";
import { hybridSearch, vectorSearch } from "../search";
import { isWeakEvidence } from "./prompt";

export interface Retrieval {
  hits: SearchHit[];
  chunks: Chunk[];
  safeMode: boolean;
  /** 근거가 약해 답하지 않아야 하면 true (refusal) */
  weak: boolean;
}

/**
 * 질문 → 검색. 벡터가 없으면 BM25 안전 모드.
 */
export function retrieve(
  question: string,
  all: Chunk[],
  opts: {
    k?: number;
    queryVec?: number[] | null;
    vectors?: Record<string, number[]> | null;
    cosineThreshold?: number;
  } = {},
): Retrieval {
  const { hits, safeMode } = hybridSearch(question, all, { k: opts.k ?? 3, queryVec: opts.queryVec, vectors: opts.vectors });
  const byId = new Map(all.map((c) => [c.id, c]));
  const chunks = hits.map((h) => byId.get(h.id)).filter((c): c is Chunk => !!c);
  // 벡터가 있으면 코사인 1순위 점수로, 안전 모드면 BM25 점수로 근거가 약한지 본다.
  let weak: boolean;
  if (!safeMode && opts.queryVec && opts.vectors) {
    const top = vectorSearch(opts.queryVec, opts.vectors, all, 1)[0];
    weak = !top || top.score < (opts.cosineThreshold ?? COSINE_REFUSAL_THRESHOLD);
  } else {
    weak = isWeakEvidence(hits);
  }
  return { hits, chunks, safeMode, weak };
}

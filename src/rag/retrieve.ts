import type { Chunk, SearchHit } from "../types";
import { hybridSearch } from "../search";
import { isWeakEvidence } from "./prompt";

export interface Retrieval {
  hits: SearchHit[];
  chunks: Chunk[];
  safeMode: boolean;
  /** 근거가 약해 답하지 않아야 하면 true (refusal) */
  weak: boolean;
}

/**
 * 질문 → 검색. 벡터스토어가 없으면(이번 라운드 기본) BM25 안전 모드.
 * 벡터스토어 로더는 이후 단계(WU-13/14)에서 붙인다.
 */
export function retrieve(
  question: string,
  all: Chunk[],
  opts: { k?: number; queryVec?: number[] | null; vectors?: Record<string, number[]> | null } = {},
): Retrieval {
  const { hits, safeMode } = hybridSearch(question, all, { k: opts.k ?? 3, queryVec: opts.queryVec, vectors: opts.vectors });
  const byId = new Map(all.map((c) => [c.id, c]));
  const chunks = hits.map((h) => byId.get(h.id)).filter((c): c is Chunk => !!c);
  return { hits, chunks, safeMode, weak: isWeakEvidence(hits) };
}

import type { Chunk, SearchHit } from "../types";
import { sortHits } from "./bm25";

/** 코사인 유사도. 길이가 다르거나 비었거나 영벡터거나 NaN이면 0. */
export function cosine(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b)) return 0;
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  const r = dot / (Math.sqrt(na) * Math.sqrt(nb));
  return Number.isFinite(r) ? r : 0;
}

export function vectorSearch(
  queryVec: number[],
  vectors: Record<string, number[]>,
  chunks: Pick<Chunk, "id" | "section">[],
  k = 5,
): SearchHit[] {
  if (!Array.isArray(queryVec) || queryVec.length === 0 || !vectors || chunks.length === 0) return [];
  const hits: SearchHit[] = [];
  for (const c of chunks) {
    const v = vectors[c.id];
    if (!v) continue;
    hits.push({ id: c.id, section: c.section, score: cosine(queryVec, v), method: "vector" });
  }
  return sortHits(hits).slice(0, Math.max(0, k));
}

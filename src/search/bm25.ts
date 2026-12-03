import type { Chunk, SearchHit } from "../types";

export const MAX_QUERY_LENGTH = 2000;

/** 공백·문장부호 기준 토큰화. 소문자로 맞춘다. */
export function tokenize(text: string): string[] {
  if (typeof text !== "string") return [];
  return text
    .toLowerCase()
    .split(/[\s\p{P}\p{S}]+/u)
    .filter((t) => t.length > 0);
}

type Doc = Pick<Chunk, "id" | "section" | "text">;

export function bm25Search(
  query: string,
  chunks: Doc[],
  k = 5,
  opts: { k1?: number; b?: number } = {},
): SearchHit[] {
  if (!Array.isArray(chunks) || chunks.length === 0) return [];
  if (typeof query !== "string") return [];
  const qTokens = [...new Set(tokenize(query.slice(0, MAX_QUERY_LENGTH)))];
  if (qTokens.length === 0) return [];

  const k1 = opts.k1 ?? 1.5;
  const b = opts.b ?? 0.75;
  const docs = chunks.map((c) => tokenize(`${c.section} ${c.text}`));
  const N = docs.length;
  const avgLen = docs.reduce((s, d) => s + d.length, 0) / N || 1;

  const df = new Map<string, number>();
  for (const t of qTokens) {
    df.set(t, docs.filter((d) => d.includes(t)).length);
  }

  const hits: SearchHit[] = [];
  docs.forEach((tokens, i) => {
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const t of qTokens) {
      const f = tf.get(t) ?? 0;
      if (f === 0) continue;
      const n = df.get(t) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * tokens.length) / avgLen));
    }
    if (score > 0) {
      hits.push({ id: chunks[i].id, section: chunks[i].section, score, method: "bm25" });
    }
  });
  return sortHits(hits).slice(0, Math.max(0, k));
}

export function sortHits(hits: SearchHit[]): SearchHit[] {
  return hits.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

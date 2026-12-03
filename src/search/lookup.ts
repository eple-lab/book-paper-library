import type { Chunk } from "../types";
import { MAX_QUERY_LENGTH, tokenize } from "./bm25";

/**
 * 책 찾기 점수: 질문이 서재의 어떤 책 제목·저자를 말하고 있는지 본다.
 * 제목 색인(title, aliases)과 저자 색인(authors, authorAliases)을 따로 bigram으로 만들고,
 * 역자·출판사는 색인하지 않는다. 채팅 화면·검색 순위에는 연결하지 않는다(점수 계산까지).
 */

type NameDoc = Pick<Chunk, "id" | "title"> & Partial<Pick<Chunk, "authors" | "aliases" | "authorAliases">>;

export interface LookupName {
  chunkId: string;
  field: "title" | "author";
  /** 중복을 뺀 bigram(영어·숫자는 단어) 토큰 */
  tokens: string[];
}

export interface LookupIndex {
  names: LookupName[];
  /** 토큰별 가중치. 이름 여러 개에 나오는 흔한 토큰일수록 작다. */
  idf: Map<string, number>;
}

export interface LookupWeights {
  /** 제목 점수 가중치. 저자 가중치는 1 - title. 0~1 */
  title: number;
  /** 있다 판정 기준 점수. 0~1 */
  threshold: number;
}

/** 값은 eval/run-lookup-eval.mjs의 근거 표로 정했다(없는 책 오판정 0건 → 있는 책 최다 → 안전 구간 가운데). */
export const DEFAULT_LOOKUP: LookupWeights = { title: 0.7, threshold: 0.65 };

export interface LookupScore {
  id: string;
  /** 0~1, 질문이 이 책의 제목(또는 별칭)을 얼마나 담고 있는지 */
  titleScore: number;
  /** 0~1, 질문이 이 책의 저자(또는 별칭) 이름을 얼마나 담고 있는지 */
  authorScore: number;
  /** title × titleScore + (1 - title) × authorScore */
  score: number;
}

export interface LookupResult {
  /** 서재에 있다고 판정하면 true */
  found: boolean;
  best: LookupScore | null;
}

const MAX_NAME_LENGTH = 200;
const MAX_NAMES_PER_FIELD = 60;

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
}

function uniqueTokens(text: string): string[] {
  return [...new Set(tokenize(text.slice(0, MAX_NAME_LENGTH)))];
}

/** 청크 목록에서 제목·저자 색인을 만든다. authors 등이 없어도(undefined) 안전하다. */
export function buildLookupIndex(chunks: NameDoc[]): LookupIndex {
  const names: LookupName[] = [];
  if (Array.isArray(chunks)) {
    for (const c of chunks) {
      if (!c || typeof c.id !== "string") continue;
      const add = (field: LookupName["field"], list: string[]) => {
        for (const text of list.slice(0, MAX_NAMES_PER_FIELD)) {
          const tokens = uniqueTokens(text);
          if (tokens.length > 0) names.push({ chunkId: c.id, field, tokens });
        }
      };
      add("title", [...(typeof c.title === "string" ? [c.title] : []), ...strings(c.aliases)]);
      add("author", [...strings(c.authors), ...strings(c.authorAliases)]);
    }
  }
  const df = new Map<string, number>();
  for (const n of names) for (const t of n.tokens) df.set(t, (df.get(t) ?? 0) + 1);
  const N = names.length;
  const idf = new Map<string, number>();
  for (const [t, d] of df) idf.set(t, Math.log(1 + (N - d + 0.5) / (d + 0.5)));
  return { names, idf };
}

/** 이름 하나의 토큰 중 질문에 들어 있는 비율(토큰 가중치 반영). */
function coverage(name: LookupName, query: Set<string>, idf: Map<string, number>): number {
  let total = 0;
  let hit = 0;
  for (const t of name.tokens) {
    const w = idf.get(t) ?? 0;
    total += w;
    if (query.has(t)) hit += w;
  }
  return total > 0 ? hit / total : 0;
}

/** 책(청크)마다 제목 점수·저자 점수·종합 점수를 계산한다. 점수 내림차순, 같으면 id 오름차순. */
export function lookupScores(query: string, index: LookupIndex, weights: LookupWeights = DEFAULT_LOOKUP): LookupScore[] {
  if (typeof query !== "string" || !index || index.names.length === 0) return [];
  const q = new Set(tokenize(query.slice(0, MAX_QUERY_LENGTH)));
  if (q.size === 0) return [];
  const w = Math.min(1, Math.max(0, weights.title));
  const best = new Map<string, { title: number; author: number }>();
  for (const n of index.names) {
    const cur = best.get(n.chunkId) ?? { title: 0, author: 0 };
    const c = coverage(n, q, index.idf);
    if (n.field === "title") cur.title = Math.max(cur.title, c);
    else cur.author = Math.max(cur.author, c);
    best.set(n.chunkId, cur);
  }
  const out: LookupScore[] = [];
  for (const [id, s] of best) {
    out.push({ id, titleScore: s.title, authorScore: s.author, score: w * s.title + (1 - w) * s.author });
  }
  return out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** 서재에 있다/없다 판정. 1순위 점수가 기준 이상이면 있다. */
export function lookupBook(query: string, index: LookupIndex, weights: LookupWeights = DEFAULT_LOOKUP): LookupResult {
  const best = lookupScores(query, index, weights)[0] ?? null;
  const t = Math.min(1, Math.max(0, weights.threshold));
  return { found: !!best && best.score >= t, best };
}

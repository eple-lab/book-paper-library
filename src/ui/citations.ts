import type { SearchHit } from "../types";

const BRACKET = /\[([^\]\n]{1,200})\]/g;
const ID = /[A-Z]{1,10}-\d{1,6}/g;

/** 답변 본문에서 `[BP-003]`, `[BP-003, BP-005]` 형태로 인용한 id를 처음 나온 순서대로 뽑는다(중복 제거). */
export function extractCitedIds(answer: string): string[] {
  if (typeof answer !== "string" || answer.length === 0) return [];
  const seen = new Set<string>();
  for (const m of answer.matchAll(BRACKET)) {
    for (const id of m[1].match(ID) ?? []) seen.add(id);
  }
  return [...seen];
}

export interface SourceGroups {
  /** 답변이 인용한 자료(인용 순서) */
  cited: SearchHit[];
  /** 검색됐지만 답변이 쓰지 않은 자료(검색 순서) */
  unused: SearchHit[];
}

/** 검색 결과를 인용됨/미사용으로 나눈다. 검색 결과에 없는 id를 인용해도 무시한다(칩을 지어내지 않는다). */
export function partitionSources(answer: string, hits: SearchHit[]): SourceGroups {
  const byId = new Map(hits.map((h) => [h.id, h]));
  const cited: SearchHit[] = [];
  const used = new Set<string>();
  for (const id of extractCitedIds(answer)) {
    const h = byId.get(id);
    if (h && !used.has(id)) {
      cited.push(h);
      used.add(id);
    }
  }
  return { cited, unused: hits.filter((h) => !used.has(h.id)) };
}

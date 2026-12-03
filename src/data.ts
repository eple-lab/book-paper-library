import type { Chunk } from "./types";

export interface LoadedChunks {
  chunks: Chunk[];
  source: "chunks.json" | "chunks.sample.json";
}

/** 이름·별칭·출판사 하나당 최대 길이 */
const MAX_NAME_LENGTH = 100;
/** title 최대 길이 */
const MAX_TITLE_LENGTH = 200;
/** 배열 하나당 최대 요소 수 */
const MAX_LIST_LENGTH = 50;

/** 글자 수(유니코드 코드포인트) */
function charLength(s: string): number {
  return [...s].length;
}

/** 빈 문자열·공백만 있는 문자열을 금지한다. */
function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

/** 이름·별칭 문자열 배열: 최대 50개, 하나당 100자 이하, 빈 문자열 금지. */
function isNameList(v: unknown): v is string[] {
  return (
    Array.isArray(v) &&
    v.length <= MAX_LIST_LENGTH &&
    v.every((s) => isNonEmptyString(s) && charLength(s) <= MAX_NAME_LENGTH)
  );
}

function isChunk(v: unknown): v is Chunk {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  if (o.kind !== "book" && o.kind !== "paper") return false;
  // title: 순수 제목, 200자 이하, 빈 문자열 금지
  if (!isNonEmptyString(o.title) || charLength(o.title) > MAX_TITLE_LENGTH) return false;
  // authors: 문자열 배열, 1개 이상 50개 이하, 이름 하나당 100자 이하, 빈 문자열 금지
  if (!isNameList(o.authors) || o.authors.length < 1) return false;
  // 선택 필드: 있으면 같은 형식 검사
  if (o.translators !== undefined && !isNameList(o.translators)) return false;
  if (o.aliases !== undefined && !isNameList(o.aliases)) return false;
  if (o.authorAliases !== undefined && !isNameList(o.authorAliases)) return false;
  if (o.publisher !== undefined && !(isNonEmptyString(o.publisher) && charLength(o.publisher) <= MAX_NAME_LENGTH))
    return false;
  // 논문에는 역자·출판사를 넣지 않는다
  if (o.kind === "paper" && (o.translators !== undefined || o.publisher !== undefined)) return false;
  return (
    typeof o.id === "string" &&
    /^BP-\d{3}$/.test(o.id) &&
    typeof o.url === "string" &&
    typeof o.section === "string" &&
    typeof o.text === "string"
  );
}

async function tryLoad(path: string): Promise<Chunk[] | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/${path}`, { cache: "default" });
    if (!res.ok) return null;
    // 재방문에는 브라우저 HTTP 캐시를 쓴다(cache: default).
    // dev 서버는 없는 파일에 index.html을 돌려줄 수 있어 JSON 파싱 실패도 "없음"으로 본다.
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return null;
    const valid = data.filter(isChunk);
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

/** chunks.json이 있으면 쓰고, 없으면 샘플을 읽는다. */
export async function loadChunks(): Promise<LoadedChunks> {
  const real = await tryLoad("chunks.json");
  if (real) return { chunks: real, source: "chunks.json" };
  const sample = await tryLoad("chunks.sample.json");
  return { chunks: sample ?? [], source: "chunks.sample.json" };
}

import type { Vectorstore } from "./embedding";

/** vectorstore.json을 읽는다. 없거나 형식이 틀리면 null → 안전 모드. */
export async function loadVectorstore(): Promise<Vectorstore | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/vectorstore.json`, { cache: "default" });
    if (!res.ok) return null;
    const d = (await res.json()) as Record<string, unknown>;
    const dims = d.dimensions;
    if (typeof dims !== "number" || !Number.isInteger(dims) || dims <= 0 || !Array.isArray(d.items)) return null;
    const vectors: Record<string, number[]> = {};
    for (const it of d.items as Record<string, unknown>[]) {
      const v = it?.vector;
      if (typeof it?.id === "string" && Array.isArray(v) && v.length === dims && v.every((n) => typeof n === "number")) {
        vectors[it.id] = v as number[];
      }
    }
    if (Object.keys(vectors).length === 0) return null;
    return {
      model: typeof d.model === "string" ? d.model : "",
      dimensions: dims,
      docPrefix: typeof d.docPrefix === "string" ? d.docPrefix : "",
      vectors,
    };
  } catch {
    return null;
  }
}

import type { Chunk } from "./types";

export interface LoadedChunks {
  chunks: Chunk[];
  source: "chunks.json" | "chunks.sample.json";
}

function isChunk(v: unknown): v is Chunk {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    /^BP-\d{3}$/.test(o.id) &&
    (o.kind === "book" || o.kind === "paper") &&
    typeof o.title === "string" &&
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

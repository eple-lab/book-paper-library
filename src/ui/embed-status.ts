import type { EmbedProgress } from "../embedding";

/** 위 막대에 보이는 짧은 임베딩 미리 받기 상태. 글은 textContent로만 넣는다. */
export function preloadLabel(p: EmbedProgress): string {
  if (p.phase === "download") {
    if (p.cached) return "임베딩: 캐시에서 불러오는 중";
    if (!p.total) return "임베딩 받는 중";
    const pct = Math.min(100, Math.floor(((p.loaded ?? 0) / p.total) * 100));
    return `임베딩 받는 중 ${pct}%`;
  }
  return p.phase === "load" ? "임베딩 준비 중" : "임베딩 준비됨";
}

export const PRELOAD_DONE = "임베딩 준비됨";
export const PRELOAD_FAILED = "임베딩은 첫 질문 때 다시 받아요";

/**
 * 접두어 사용 여부는 [결정 필요] (팀장이 ONNX 벡터로 시험 중). 결과가 나올 때까지 기본값은 접두어 없음.
 * 문서 쪽은 vectorstore.json의 docPrefix와 짝이 맞아야 한다.
 */
export const DEFAULT_QUERY_PREFIX = "";
export const DEFAULT_DOC_PREFIX = "";

/** 후보: embeddinggemma 권장 접두어. 쓰려면 BrowserEmbedder 생성자와 벡터 생성 스크립트에 같이 넘긴다. */
export const GEMMA_QUERY_PREFIX = "task: search result | query: ";
export const GEMMA_DOC_PREFIX = "title: none | text: ";

export function withPrefix(text: string, prefix: string): string {
  return `${prefix}${text}`;
}

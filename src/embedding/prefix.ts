/**
 * embeddinggemma 접두어. 팀장 시험(ONNX q4)에서 접두어 사용이 범위 밖 구분에 더 좋아 기본값으로 쓴다.
 * 문서 쪽은 vectorstore.json의 docPrefix와 짝이 맞아야 한다(다르면 안전 모드).
 */
export const GEMMA_QUERY_PREFIX = "task: search result | query: ";
export const GEMMA_DOC_PREFIX = "title: none | text: ";
export const DEFAULT_QUERY_PREFIX = GEMMA_QUERY_PREFIX;
export const DEFAULT_DOC_PREFIX = GEMMA_DOC_PREFIX;

export function withPrefix(text: string, prefix: string): string {
  return `${prefix}${text}`;
}

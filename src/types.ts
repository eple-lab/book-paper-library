export interface Chunk {
  id: string;
  kind: "book" | "paper";
  /** 순수 제목 (저자·역자·출판사 표기 없음), 200자 이하, 빈 문자열 금지 */
  title: string;
  /** 저자 이름 문자열 배열, 1개 이상 50개 이하, 이름 하나당 100자 이하, 빈 문자열 금지 (형식 검사는 isChunk에서 필수 확인) */
  authors: string[];
  /** 역자 이름 문자열 배열 (선택), 50개 이하, 이름 하나당 100자 이하, 빈 문자열 금지. kind가 paper면 쓰지 않음 */
  translators?: string[];
  /** 출판사 문자열 (선택), 100자 이하, 빈 문자열 금지. kind가 paper면 쓰지 않음 */
  publisher?: string;
  /** 화면에 보이지 않는 검색용 제목 별칭 문자열 배열 (선택), 50개 이하, 하나당 100자 이하, 빈 문자열 금지. 키워드 색인에만 쓴다 */
  aliases?: string[];
  /** 화면에 보이지 않는 검색용 저자 별칭 문자열 배열 (선택), 50개 이하, 하나당 100자 이하, 빈 문자열 금지. 키워드 색인에만 쓴다 */
  authorAliases?: string[];
  url: string;
  section: string;
  text: string;
}

export interface SearchHit {
  id: string;
  section: string;
  score: number;
  /** 검색 방식. "title"은 제목 색인(#41)이 올린 항목, "pick"은 검색이 아니라 사람이 고른 추천(FEAT-14). 모르는 값이 와도 화면은 그대로 보여 준다. */
  method: "vector" | "bm25" | "title" | "pick";
}

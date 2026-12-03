import type { Chunk } from "../types";

/**
 * 청크 표시 라벨: '제목 - 저자 (역자 옮김, 출판사)'.
 * - 저자는 2명까지 모두 ', '로 잇고, 3명부터는 '첫 저자 외'.
 * - 역자가 여럿이면 ', '로 잇고 뒤에 ' 옮김'.
 * - 값이 없는 부분은 생략하고, 괄호 안이 모두 비면 괄호도 생략한다. 저자가 비면 ' - ' 부분도 생략한다.
 * - aliases·authorAliases는 화면에 보이지 않는다 (쓰지 않는다).
 * 순수 함수. 문자열은 그대로 쓰고 이스케이프·변형하지 않는다 (화면 출력은 textContent로만).
 */
export function chunkLabel(chunk: Chunk): string {
  const title = chunk.title ?? "";
  const authors = cleanList(chunk.authors);
  const translators = cleanList(chunk.translators);
  const publisher = typeof chunk.publisher === "string" && chunk.publisher.trim().length > 0 ? chunk.publisher : undefined;

  let label = title;
  const authorPart = formatAuthors(authors);
  if (authorPart) label += ` - ${authorPart}`;

  const inner: string[] = [];
  if (translators.length > 0) inner.push(`${translators.join(", ")} 옮김`);
  if (publisher !== undefined) inner.push(publisher);
  if (inner.length > 0) label += ` (${inner.join(", ")})`;

  return label;
}

function cleanList(list: string[] | undefined): string[] {
  return (list ?? []).filter((s) => typeof s === "string" && s.trim().length > 0);
}

function formatAuthors(authors: string[]): string {
  if (authors.length === 0) return "";
  if (authors.length <= 2) return authors.join(", ");
  return `${authors[0]} 외`;
}

import { extractCitedIds } from "../ui/citations";
import { REFUSAL_CONFIG } from "./config";

/** 꾸밈 기호까지 포함해 REFUSAL 표식 하나를 잡는다: [REFUSAL], **[REFUSAL]**, `REFUSAL`, refusal: 등 */
const MARKER_RE = /[*_`#>~ \t]*[[【(<]?[ \t]*refusal[ \t]*[\]】)>]?[*_`~]*[ \t]*[:：]?/gi;
const MARKER_TEST = /refusal/i;

/** 첫 줄: 앞의 빈 줄을 건너뛴 첫 줄의 내용(줄바꿈 전까지) */
export function firstLineOf(text: string): string {
  if (typeof text !== "string") return "";
  const t = text.replace(/^\s+/, "");
  const i = t.indexOf("\n");
  return i === -1 ? t : t.slice(0, i);
}

/**
 * 스트리밍 중 첫 줄 검사를 끝내도 되는지: 줄바꿈이 나왔거나, 모은 글자가 holdChars 이상이면 true.
 * 그 전에는 화면에 내보내지 않고 모아 둔다.
 */
export function isFirstLineReady(buffer: string, holdChars: number = REFUSAL_CONFIG.firstLineHoldChars): boolean {
  if (typeof buffer !== "string") return false;
  const t = buffer.replace(/^\s+/, "");
  return t.includes("\n") || t.length >= holdChars;
}

/**
 * 스트리밍 중 화면에 보일 글. 첫 줄 검사가 끝나기 전(done=false)에는 빈 문자열이라 표식이 새어 나가지 않는다.
 * 끝났거나 취소됐으면(done=true) 모아 둔 글도 같은 검사를 거쳐 내보낸다. 항상 표식을 지운 글을 돌려준다.
 */
export function visibleText(raw: string, done = false, holdChars: number = REFUSAL_CONFIG.firstLineHoldChars): string {
  if (typeof raw !== "string") return "";
  if (!done && !isFirstLineReady(raw, holdChars)) return "";
  return stripMarkers(raw);
}

/** 첫 줄에 표식이 있는가(꾸밈 기호·대소문자 무시). 줄 안 어디에 있어도 잡는다. */
export function hasMarkerInFirstLine(text: string): boolean {
  return MARKER_TEST.test(firstLineOf(text));
}

/** 본문 어디에든 남은 표식과 그 꾸밈 기호를 지운다. 표식이 없으면 입력을 그대로 돌려준다. */
export function stripMarkers(text: string): string {
  if (typeof text !== "string") return "";
  if (!MARKER_TEST.test(text)) return text;
  return text
    .replace(MARKER_RE, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[ \t]+/gm, "")
    .replace(/^\s+/, "");
}

export interface MarkerResult {
  /** 거절로 처리해야 하면 true (표식이 있고, 자료 id를 붙인 추천이 아닐 때) */
  refused: boolean;
  /** 표식을 지운 본문. 화면에는 이것만 보인다 */
  text: string;
  /** 표식은 있었지만 자료 id를 붙인 추천이라 추천으로 처리했으면 true */
  markerIgnored: boolean;
}

/**
 * 답변 전체(또는 첫 줄 검사에 쓰는 앞부분)에서 표식을 판정한다.
 * - 첫 줄에 표식이 있으면 거절. 단, 답변이 실제 자료 id([BP-xxx])를 붙여 추천했으면 추천으로 처리한다.
 * - 첫 줄에 없어도 본문에 남은 표식은 지운다(거절로 보지는 않는다).
 * knownIds를 주면 그 id만 "실제 자료"로 센다(지어낸 id는 무시). 주지 않으면 id 모양이면 센다.
 */
export function resolveMarker(answer: string, knownIds?: Iterable<string>): MarkerResult {
  const text = typeof answer === "string" ? answer : "";
  const marked = hasMarkerInFirstLine(text);
  const cleaned = stripMarkers(text);
  if (!marked) return { refused: false, text: cleaned, markerIgnored: false };

  const cited = extractCitedIds(cleaned);
  const known = knownIds ? new Set(knownIds) : null;
  const hasRealCitation = known ? cited.some((id) => known.has(id)) : cited.length > 0;
  if (hasRealCitation) return { refused: false, text: cleaned, markerIgnored: true };
  return { refused: true, text: cleaned, markerIgnored: false };
}

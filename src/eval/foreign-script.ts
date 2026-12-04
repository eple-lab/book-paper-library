/**
 * 답변에 한글·로마자·숫자·공백·일반 기호 밖의 문자가 섞였는지 감지한다(감지만 하고 답은 고치지 않는다).
 * 허용: 한글, 로마자(영문 제목·악센트 포함), 공통 문자(숫자·공백·기호·문장부호·이모지).
 * 감지: 한자, 일본어 가나, 키릴(러시아어) 등 그 밖의 문자.
 */
const HANGUL = /\p{Script=Hangul}/u;
const LATIN = /\p{Script=Latin}/u;
const COMMON = /[\p{Script=Common}\p{Script=Inherited}]/u;
const HAN = /\p{Script=Han}/u;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const CYRILLIC = /\p{Script=Cyrillic}/u;

export type ForeignScript = "한자" | "일본어 가나" | "키릴" | "기타";

/** 섞여 있는 외국 문자 종류(중복 없이, 처음 나온 순서). 없으면 빈 배열. */
export function detectForeignScripts(text: unknown): ForeignScript[] {
  if (typeof text !== "string") return [];
  const found = new Set<ForeignScript>();
  for (const ch of text) {
    if (HANGUL.test(ch) || LATIN.test(ch) || COMMON.test(ch)) continue;
    if (HAN.test(ch)) found.add("한자");
    else if (KANA.test(ch)) found.add("일본어 가나");
    else if (CYRILLIC.test(ch)) found.add("키릴");
    else found.add("기타");
  }
  return [...found];
}

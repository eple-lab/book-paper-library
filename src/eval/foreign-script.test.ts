import { describe, expect, it } from "vitest";
import { detectForeignScripts } from "./foreign-script";

describe("detectForeignScripts", () => {
  it("한자·키릴·가나를 감지한다", () => {
    expect(detectForeignScripts("이 책은 推薦해요")).toEqual(["한자"]);
    expect(detectForeignScripts("Привет 안녕")).toEqual(["키릴"]);
    expect(detectForeignScripts("こんにちは")).toEqual(["일본어 가나"]);
    expect(detectForeignScripts("カタカナ")).toEqual(["일본어 가나"]);
    expect(detectForeignScripts("한자漢 키릴я 가나あ")).toEqual(["한자", "키릴", "일본어 가나"]);
  });
  it("한글·영문 제목·숫자·기호는 통과한다", () => {
    expect(detectForeignScripts("안녕하세요, 책논서재 도우미입니다. 오늘은 어떤 책을 읽고 싶으세요?")).toEqual([]);
    expect(detectForeignScripts("Attention Is All You Need [BP-009] (2017) — 논문이에요!")).toEqual([]);
    expect(detectForeignScripts("『슈퍼인텔리전스』[BP-007] ReAct: Synergizing 1/3 → ✓ 👍 “따옴표” …")).toEqual([]);
    expect(detectForeignScripts("Sébastien Bubeck 외")).toEqual([]);
  });
  it("빈 값·문자열이 아닌 값은 빈 배열", () => {
    expect(detectForeignScripts("")).toEqual([]);
    expect(detectForeignScripts(undefined)).toEqual([]);
    expect(detectForeignScripts(42)).toEqual([]);
  });
  it("아주 긴 입력도 처리한다", () => {
    expect(detectForeignScripts(`${"가".repeat(100000)}я`)).toEqual(["키릴"]);
  });
});

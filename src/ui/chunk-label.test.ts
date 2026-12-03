import { describe, it, expect } from "vitest";
import type { Chunk } from "../types";
import { chunkLabel } from "./chunk-label";

const base: Chunk = {
  id: "BP-001",
  kind: "book",
  title: "존재와 시간",
  authors: ["마르틴 하이데거"],
  url: "https://example.com",
  section: "존재와 시간",
  text: "본문",
};

const make = (over: Partial<Chunk>): Chunk => ({ ...base, ...over });

describe("chunkLabel", () => {
  it("저자 1명: '제목 - 저자'", () => {
    expect(chunkLabel(make({}))).toBe("존재와 시간 - 마르틴 하이데거");
  });

  it("저자 2명까지 모두 ', '로 잇는다", () => {
    expect(chunkLabel(make({ authors: ["갑", "을"] }))).toBe("존재와 시간 - 갑, 을");
  });

  it("저자 3명부터는 '첫 저자 외'", () => {
    expect(chunkLabel(make({ authors: ["갑", "을", "병"] }))).toBe("존재와 시간 - 갑 외");
    expect(chunkLabel(make({ authors: ["갑", "을", "병", "정"] }))).toBe("존재와 시간 - 갑 외");
  });

  it("역자·출판사가 있으면 괄호 안에 '역자 옮김, 출판사'", () => {
    expect(chunkLabel(make({ translators: ["전양범"], publisher: "동서문화사" }))).toBe(
      "존재와 시간 - 마르틴 하이데거 (전양범 옮김, 동서문화사)",
    );
  });

  it("역자만 있으면 '(역자 옮김)'", () => {
    expect(chunkLabel(make({ translators: ["전양범"] }))).toBe("존재와 시간 - 마르틴 하이데거 (전양범 옮김)");
  });

  it("출판사만 있으면 '(출판사)'", () => {
    expect(chunkLabel(make({ publisher: "김영사" }))).toBe("존재와 시간 - 마르틴 하이데거 (김영사)");
  });

  it("역자가 여럿이면 ', '로 잇고 뒤에 ' 옮김'", () => {
    expect(chunkLabel(make({ translators: ["갑", "을", "병"], publisher: "출판사" }))).toBe(
      "존재와 시간 - 마르틴 하이데거 (갑, 을, 병 옮김, 출판사)",
    );
  });

  it("값이 없는 부분은 생략하고 괄호 안이 모두 비면 괄호도 생략한다", () => {
    expect(chunkLabel(make({ translators: [], publisher: undefined }))).toBe("존재와 시간 - 마르틴 하이데거");
    expect(chunkLabel(make({ translators: ["전양범"] , publisher: undefined }))).toBe(
      "존재와 시간 - 마르틴 하이데거 (전양범 옮김)",
    );
  });

  it("저자가 비면 ' - ' 부분도 생략한다", () => {
    expect(chunkLabel(make({ authors: [] }))).toBe("존재와 시간");
    expect(chunkLabel(make({ authors: [], publisher: "동서문화사" }))).toBe("존재와 시간 (동서문화사)");
  });

  it("논문(kind=paper): 역자·출판사 없이 '제목 - 저자'", () => {
    expect(
      chunkLabel(make({ kind: "paper", title: "Attention Is All You Need", authors: ["Ashish Vaswani"], section: "AI 논문" })),
    ).toBe("Attention Is All You Need - Ashish Vaswani");
  });

  it("빈 배열은 아무것도 더하지 않는다", () => {
    expect(chunkLabel(make({ authors: [], translators: [], aliases: [], authorAliases: [] }))).toBe("존재와 시간");
  });

  it("aliases·authorAliases는 화면에 보이지 않는다", () => {
    const label = chunkLabel(
      make({ aliases: ["숨은 제목 별칭"], authorAliases: ["숨은 저자 별칭", "하이데거"] }),
    );
    expect(label).toBe("존재와 시간 - 마르틴 하이데거");
    expect(label).not.toContain("숨은");
    expect(label).not.toContain("별칭");
  });

  it("태그·따옴표 같은 특수문자가 글자 그대로 나온다", () => {
    const title = `<script>alert("x")</script> & '제목' "큰" \`백틱\` <b>굵게</b>`;
    const author = `O'Brien & "Smith" <i>Jr.</i> \`x\``;
    const translator = `<u>역자</u> & "옮김" 'q'`;
    const publisher = `<em>출판사</em> & 'Co' "Press"`;
    const label = chunkLabel(
      make({ title, authors: [author], translators: [translator], publisher, aliases: [`<img src=x onerror=alert(1)>`] }),
    );
    expect(label).toBe(`${title} - ${author} (${translator} 옮김, ${publisher})`);
  });

  it("요구 예시를 그대로 만든다", () => {
    expect(
      chunkLabel(make({ title: "존재와 시간", authors: ["마르틴 하이데거"], translators: ["전양범"], publisher: "동서문화사" })),
    ).toBe("존재와 시간 - 마르틴 하이데거 (전양범 옮김, 동서문화사)");
    expect(
      chunkLabel(
        make({
          kind: "paper",
          title: "Attention Is All You Need",
          authors: ["Ashish Vaswani", "Noam Shazeer", "Niki Parmar"],
        }),
      ),
    ).toBe("Attention Is All You Need - Ashish Vaswani 외");
    expect(
      chunkLabel(make({ title: "어떻게 인간과 공존하는 인공지능을 만들 것인가", authors: ["스튜어트 러셀"], publisher: "김영사" })),
    ).toBe("어떻게 인간과 공존하는 인공지능을 만들 것인가 - 스튜어트 러셀 (김영사)");
  });
});

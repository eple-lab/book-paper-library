import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOC_PREFIX,
  DEFAULT_QUERY_PREFIX,
  GEMMA_DOC_PREFIX,
  GEMMA_QUERY_PREFIX,
  withPrefix,
} from "./prefix";

describe("접두어", () => {
  it("기본값은 embeddinggemma 접두어 (팀장 시험 결과)", () => {
    expect(DEFAULT_QUERY_PREFIX).toBe(GEMMA_QUERY_PREFIX);
    expect(DEFAULT_DOC_PREFIX).toBe(GEMMA_DOC_PREFIX);
    expect(withPrefix("무엇을 읽을까?", DEFAULT_QUERY_PREFIX)).toBe("task: search result | query: 무엇을 읽을까?");
  });

  it("후보 접두어 값", () => {
    expect(GEMMA_QUERY_PREFIX).toBe("task: search result | query: ");
    expect(GEMMA_DOC_PREFIX).toBe("title: none | text: ");
  });

  it("withPrefix는 접두어를 앞에 붙이고 빈 본문도 처리한다", () => {
    expect(withPrefix("질문", GEMMA_QUERY_PREFIX)).toBe("task: search result | query: 질문");
    expect(withPrefix("", GEMMA_DOC_PREFIX)).toBe("title: none | text: ");
  });
});

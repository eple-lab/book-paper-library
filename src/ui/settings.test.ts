import { describe, expect, it } from "vitest";
import { THINKING_HINT, URL_HINT, thinkingChoices } from "./settings";

describe("엔진별 추론 선택지", () => {
  it("Gemini는 minimal(기본)부터 high까지와 모델 기본", () => {
    expect(thinkingChoices("gemini").map((c) => c.value)).toEqual(["minimal", "low", "medium", "high", "default"]);
    expect(thinkingChoices("gemini")[0].label).toContain("기본");
  });
  it("Ollama·vLLM은 끄기(기본)·켜기·서버 기본", () => {
    for (const k of ["ollama", "vllm"] as const) {
      expect(thinkingChoices(k).map((c) => c.value)).toEqual(["off", "on", "default"]);
    }
  });
  it("Gemini 안내는 완전히 끌 수 없다고 알린다", () => {
    expect(THINKING_HINT.gemini).toContain("완전히 끌 수 없어요");
  });
});

describe("주소 안내", () => {
  it("vLLM은 OpenAI 호환 경로를 밝힌다", () => {
    expect(URL_HINT.vllm).toContain("OpenAI 호환");
    expect(URL_HINT.vllm).toContain("/v1/chat/completions");
  });
});

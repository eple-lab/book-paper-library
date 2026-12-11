import { describe, expect, it } from "vitest";
import {
  DEFAULT_TEMPERATURE,
  convertThinking,
  geminiGenerationConfig,
  ollamaOptionFields,
  parseTemperature,
  parseThinking,
  requestOptionFields,
} from "./options";

describe("requestOptionFields", () => {
  it("기본: 온도 0.3, 추론 끄기", () => {
    expect(DEFAULT_TEMPERATURE).toBe(0.3);
    expect(requestOptionFields({})).toEqual({ temperature: 0.3, chat_template_kwargs: { enable_thinking: false } });
  });
  it("값을 바꾸면 그대로 반영된다", () => {
    expect(requestOptionFields({ temperature: 0.7, thinking: "on" })).toEqual({
      temperature: 0.7,
      chat_template_kwargs: { enable_thinking: true },
    });
    expect(requestOptionFields({ temperature: 0 }).temperature).toBe(0);
  });
  it("비우면(null/default) 서버 기본: 보내지 않는다", () => {
    expect(requestOptionFields({ temperature: null, thinking: "default" })).toEqual({});
  });
});

describe("parseTemperature / parseThinking", () => {
  it("빈 값·숫자가 아닌 값은 null, 범위 밖은 0~2로 맞춘다", () => {
    expect(parseTemperature("")).toBeNull();
    expect(parseTemperature("  ")).toBeNull();
    expect(parseTemperature("abc")).toBeNull();
    expect(parseTemperature("Infinity")).toBeNull();
    expect(parseTemperature(undefined)).toBeNull();
    expect(parseTemperature("0.5")).toBe(0.5);
    expect(parseTemperature("0")).toBe(0);
    expect(parseTemperature("-3")).toBe(0);
    expect(parseTemperature("99")).toBe(2);
  });
  it("추론 값 검사", () => {
    expect(parseThinking("off")).toBe("off");
    expect(parseThinking("default")).toBe("default");
    expect(parseThinking("x")).toBeNull();
    expect(parseThinking(1)).toBeNull();
  });
});

describe("엔진별 옵션 모양", () => {
  it("Ollama: 기본은 options.temperature 0.3과 think:false, 서버 기본이면 비운다", () => {
    expect(ollamaOptionFields({})).toEqual({ options: { temperature: 0.3 }, think: false });
    expect(ollamaOptionFields({ temperature: 0, thinking: "on" })).toEqual({ options: { temperature: 0 }, think: true });
    expect(ollamaOptionFields({ temperature: null, thinking: "default" })).toEqual({});
  });
  it("Gemini: 기본은 thinkingLevel minimal, 수준은 그대로, 모델 기본이면 비운다(thinkingBudget은 쓰지 않는다)", () => {
    expect(geminiGenerationConfig({})).toEqual({ temperature: 0.3, thinkingConfig: { thinkingLevel: "minimal" } });
    expect(geminiGenerationConfig({ temperature: 1, thinking: "medium" })).toEqual({ temperature: 1, thinkingConfig: { thinkingLevel: "medium" } });
    expect(geminiGenerationConfig({ temperature: null, thinking: "default" })).toEqual({});
    expect(JSON.stringify(geminiGenerationConfig({ thinking: "high" }))).not.toContain("thinkingBudget");
  });
  it("Gemini: 예전 값 끄기·켜기는 minimal·high로 옮긴다", () => {
    expect(geminiGenerationConfig({ thinking: "off" })).toEqual({ temperature: 0.3, thinkingConfig: { thinkingLevel: "minimal" } });
    expect(geminiGenerationConfig({ thinking: "on" })).toEqual({ temperature: 0.3, thinkingConfig: { thinkingLevel: "high" } });
  });
  it("Ollama·vLLM: Gemini 수준이 넘어오면 minimal은 끄기, low 이상은 켜기", () => {
    expect(ollamaOptionFields({ thinking: "minimal" })).toEqual({ options: { temperature: 0.3 }, think: false });
    expect(ollamaOptionFields({ thinking: "low" })).toEqual({ options: { temperature: 0.3 }, think: true });
    expect(requestOptionFields({ thinking: "high" })).toEqual({ temperature: 0.3, chat_template_kwargs: { enable_thinking: true } });
  });
});

describe("convertThinking (엔진을 바꿀 때)", () => {
  it("Gemini로: 끄기→minimal, 켜기→high, 기본·수준은 그대로", () => {
    expect(convertThinking("off", true)).toBe("minimal");
    expect(convertThinking("on", true)).toBe("high");
    expect(convertThinking("default", true)).toBe("default");
    expect(convertThinking("low", true)).toBe("low");
  });
  it("다른 엔진으로: minimal→끄기, low 이상→켜기, 기본은 그대로", () => {
    expect(convertThinking("minimal", false)).toBe("off");
    expect(convertThinking("medium", false)).toBe("on");
    expect(convertThinking("default", false)).toBe("default");
    expect(convertThinking("off", false)).toBe("off");
  });
  it("parseThinking은 수준 값도 받고 모르는 값은 버린다", () => {
    expect(parseThinking("minimal")).toBe("minimal");
    expect(parseThinking("xhigh")).toBeNull();
    expect(parseThinking("<script>")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  DEFAULT_TEMPERATURE,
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
  it("Gemini: 추론 끄기는 thinkingBudget 0, 켜기는 -1, 서버 기본이면 비운다", () => {
    expect(geminiGenerationConfig({})).toEqual({ temperature: 0.3, thinkingConfig: { thinkingBudget: 0 } });
    expect(geminiGenerationConfig({ temperature: 1, thinking: "on" })).toEqual({ temperature: 1, thinkingConfig: { thinkingBudget: -1 } });
    expect(geminiGenerationConfig({ temperature: null, thinking: "default" })).toEqual({});
  });
});

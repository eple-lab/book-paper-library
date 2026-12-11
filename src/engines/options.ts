/** 생성 옵션(온도·추론). 엔진마다 요청에 싣는 모양만 다르다. 효과는 엔진에서 시험하기 전에는 알 수 없다(추정). */
export type Thinking = "off" | "on" | "default";
/** Gemini 3.x 이후의 추론 수준(thinkingLevel). 완전히 끄는 값은 없고 minimal이 "거의 끔"이다(docs/09 4절). */
export type ThinkingLevel = "minimal" | "low" | "medium" | "high";
export const THINKING_LEVELS: readonly ThinkingLevel[] = ["minimal", "low", "medium", "high"];
/** 설정에 저장되는 값. Ollama·vLLM은 off/on/default, Gemini는 수준/default를 쓴다. */
export type ThinkingChoice = Thinking | ThinkingLevel;

export const DEFAULT_TEMPERATURE = 0.3;
export const DEFAULT_THINKING: Thinking = "off";
export const DEFAULT_GEMINI_THINKING: ThinkingLevel = "minimal";
export const MIN_TEMPERATURE = 0;
export const MAX_TEMPERATURE = 2;

/** 설정 화면 입력 → 온도. 빈 칸·숫자가 아닌 값은 null(서버 기본). 범위 밖은 0~2로 맞춘다. */
export function parseTemperature(raw: unknown): number | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.min(MAX_TEMPERATURE, Math.max(MIN_TEMPERATURE, n));
}

export function parseThinking(raw: unknown): ThinkingChoice | null {
  if (raw === "off" || raw === "on" || raw === "default") return raw;
  return THINKING_LEVELS.includes(raw as ThinkingLevel) ? (raw as ThinkingLevel) : null;
}

/** 켜기/끄기 엔진(Ollama·vLLM)용으로 바꾼다. minimal은 끄기, low 이상은 켜기. */
export function toOnOff(th: ThinkingChoice): Thinking {
  if (th === "off" || th === "on" || th === "default") return th;
  return th === "minimal" ? "off" : "on";
}

/** Gemini용으로 바꾼다. 끄기는 minimal(가장 가까운 값), 켜기는 high, default는 보내지 않음. */
export function toGeminiLevel(th: ThinkingChoice): ThinkingLevel | "default" {
  if (th === "off") return "minimal";
  if (th === "on") return "high";
  return th;
}

/** 엔진을 바꿀 때 화면의 추론 값을 새 엔진의 선택지로 옮긴다. */
export function convertThinking(th: ThinkingChoice, toGemini: boolean): ThinkingChoice {
  return toGemini ? toGeminiLevel(th) : toOnOff(th);
}

/** vLLM(OpenAI 호환) 요청에 덧붙일 옵션 필드. cfg 값이 없으면 기본(온도 0.3, 추론 끄기), null/"default"면 보내지 않는다(서버 기본). */
export function requestOptionFields(opts: {
  temperature?: number | null;
  thinking?: ThinkingChoice;
}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const t = opts.temperature === undefined ? DEFAULT_TEMPERATURE : opts.temperature;
  if (typeof t === "number" && Number.isFinite(t)) out.temperature = t;
  const th = toOnOff(opts.thinking ?? DEFAULT_THINKING);
  if (th === "off") out.chat_template_kwargs = { enable_thinking: false };
  else if (th === "on") out.chat_template_kwargs = { enable_thinking: true };
  return out;
}

type OptionInput = { temperature?: number | null; thinking?: ThinkingChoice };

function resolvedTemp(opts: OptionInput): number | null {
  const t = opts.temperature === undefined ? DEFAULT_TEMPERATURE : opts.temperature;
  return typeof t === "number" && Number.isFinite(t) ? t : null;
}

/** Ollama /api/chat 요청에 덧붙일 필드. 온도는 options.temperature, 추론은 최상위 think. null/"default"면 보내지 않는다. */
export function ollamaOptionFields(opts: OptionInput): Record<string, unknown> {
  const t = resolvedTemp(opts);
  const th = toOnOff(opts.thinking ?? DEFAULT_THINKING);
  const out: Record<string, unknown> = {};
  if (t !== null) out.options = { temperature: t };
  if (th === "off") out.think = false;
  else if (th === "on") out.think = true;
  return out;
}

/**
 * Gemini generateContent의 generationConfig. 비면 {}.
 * 추론은 thinkingConfig.thinkingLevel(minimal·low·medium·high)로 보낸다. 3.x 모델은 추론을 완전히 끌 수 없고
 * thinkingBudget 0은 거절하기도 해서(2026-12-11 gemini-3.5-flash-lite 400) 쓰지 않는다. 기본은 minimal("거의 끔").
 * 값이 없으면 minimal, "default"면 보내지 않아 모델 기본값을 따른다(모델마다 다르다, docs/09 4절).
 */
export function geminiGenerationConfig(opts: OptionInput): Record<string, unknown> {
  const t = resolvedTemp(opts);
  const level = toGeminiLevel(opts.thinking ?? DEFAULT_GEMINI_THINKING);
  const out: Record<string, unknown> = {};
  if (t !== null) out.temperature = t;
  if (level !== "default") out.thinkingConfig = { thinkingLevel: level };
  return out;
}

export const OPTIONS_DROPPED_NOTICE = "옵션을 받지 않아 기본값으로 답했어요.";

/** 생성 옵션(온도·추론). 엔진마다 요청에 싣는 모양만 다르다. 효과는 엔진에서 시험하기 전에는 알 수 없다(추정). */
export type Thinking = "off" | "on" | "default";

export const DEFAULT_TEMPERATURE = 0.3;
export const DEFAULT_THINKING: Thinking = "off";
export const MIN_TEMPERATURE = 0;
export const MAX_TEMPERATURE = 2;

/** 설정 화면 입력 → 온도. 빈 칸·숫자가 아닌 값은 null(서버 기본). 범위 밖은 0~2로 맞춘다. */
export function parseTemperature(raw: unknown): number | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.min(MAX_TEMPERATURE, Math.max(MIN_TEMPERATURE, n));
}

export function parseThinking(raw: unknown): Thinking | null {
  return raw === "off" || raw === "on" || raw === "default" ? raw : null;
}

/** vLLM(OpenAI 호환) 요청에 덧붙일 옵션 필드. cfg 값이 없으면 기본(온도 0.3, 추론 끄기), null/"default"면 보내지 않는다(서버 기본). */
export function requestOptionFields(opts: {
  temperature?: number | null;
  thinking?: Thinking;
}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const t = opts.temperature === undefined ? DEFAULT_TEMPERATURE : opts.temperature;
  if (typeof t === "number" && Number.isFinite(t)) out.temperature = t;
  const th = opts.thinking ?? DEFAULT_THINKING;
  if (th === "off") out.chat_template_kwargs = { enable_thinking: false };
  else if (th === "on") out.chat_template_kwargs = { enable_thinking: true };
  return out;
}

type OptionInput = { temperature?: number | null; thinking?: Thinking };

function resolved(opts: OptionInput): { t: number | null; th: Thinking } {
  const t = opts.temperature === undefined ? DEFAULT_TEMPERATURE : opts.temperature;
  return { t: typeof t === "number" && Number.isFinite(t) ? t : null, th: opts.thinking ?? DEFAULT_THINKING };
}

/** Ollama /api/chat 요청에 덧붙일 필드. 온도는 options.temperature, 추론은 최상위 think. null/"default"면 보내지 않는다. */
export function ollamaOptionFields(opts: OptionInput): Record<string, unknown> {
  const { t, th } = resolved(opts);
  const out: Record<string, unknown> = {};
  if (t !== null) out.options = { temperature: t };
  if (th === "off") out.think = false;
  else if (th === "on") out.think = true;
  return out;
}

/** Gemini generateContent의 generationConfig. 추론 끄기는 thinkingBudget 0, 켜기는 -1(모델이 정함). 비면 {}. */
export function geminiGenerationConfig(opts: OptionInput): Record<string, unknown> {
  const { t, th } = resolved(opts);
  const out: Record<string, unknown> = {};
  if (t !== null) out.temperature = t;
  if (th === "off") out.thinkingConfig = { thinkingBudget: 0 };
  else if (th === "on") out.thinkingConfig = { thinkingBudget: -1 };
  return out;
}

export const OPTIONS_DROPPED_NOTICE = "옵션을 받지 않아 기본값으로 답했어요.";

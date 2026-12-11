import { GEMINI_DEFAULTS, OLLAMA_DEFAULTS, createAdapter } from "../engines";
import type { ConnectionResult, EngineConfig, EngineKind } from "../engines";
import {
  DEFAULT_GEMINI_THINKING,
  DEFAULT_TEMPERATURE,
  DEFAULT_THINKING,
  convertThinking,
  parseTemperature,
  parseThinking,
} from "../engines/options";
import type { ThinkingChoice } from "../engines/options";
import { INSECURE_KEY_WARNING, shouldWarnInsecureKey } from "../engines/key-safety";
import { createCheckResult } from "./check-result";
import { el } from "./dom";

export interface Settings {
  kind: EngineKind;
  cfg: EngineConfig;
}

const KIND_LABEL: Record<EngineKind, string> = {
  ollama: "Ollama (내 컴퓨터)",
  vllm: "vLLM · OpenAI 호환 서버 (ngrok)",
  gemini: "Gemini API",
};

/** 주소 칸 안내. 경로는 앱이 붙이므로 바탕 주소만 넣는다. */
export const URL_HINT: Record<EngineKind, string> = {
  ollama: "바탕 주소만 넣어요. 앱이 /api/chat을 붙여요.",
  vllm: "OpenAI 호환 서버(/v1/chat/completions)예요. /v1 앞까지만 넣으면 앱이 /v1/chat/completions를 붙여요.",
  gemini: "바탕 주소만 넣어요. 앱이 /v1beta/models/…를 붙여요.",
};

/** 엔진별 추론 선택지. Gemini는 끌 수 없어 수준을 고르고, 나머지는 켜기·끄기다. */
export function thinkingChoices(kind: EngineKind): { value: ThinkingChoice; label: string }[] {
  if (kind === "gemini")
    return [
      { value: "minimal", label: "minimal · 거의 끔 (기본)" },
      { value: "low", label: "low" },
      { value: "medium", label: "medium" },
      { value: "high", label: "high" },
      { value: "default", label: "모델 기본" },
    ];
  return [
    { value: "off", label: "끄기 (기본)" },
    { value: "on", label: "켜기" },
    { value: "default", label: "서버 기본" },
  ];
}

export const THINKING_HINT: Record<"gemini" | "other", string> = {
  gemini:
    "Gemini 3.x는 추론을 완전히 끌 수 없어요. minimal이 가장 빠르고, 모델 기본값은 모델마다 달라요. 모델이 이 값을 받지 않으면(400 오류) 옵션 없이 한 번 다시 시도하고 알려 드려요.",
  other: "기본은 끄기예요. 엔진이 이 옵션을 거절하면(400 오류) 옵션 없이 한 번 다시 시도하고 알려 드려요.",
};

/** 엔진을 바꿀 때 채울 기본 주소·모델. vLLM은 ngrok 주소가 매번 달라 비워 둔다. */
const KIND_DEFAULTS: Record<EngineKind, { baseUrl: string; model: string }> = {
  ollama: OLLAMA_DEFAULTS,
  vllm: { baseUrl: "", model: "" },
  gemini: GEMINI_DEFAULTS,
};

const STORAGE_KEY = "bpl.settings.v1";

/** 키를 뺀 설정만 sessionStorage에 둔다. 키는 메모리에만 있다. */
function loadSaved(): Partial<Settings["cfg"]> & { kind?: EngineKind } {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const o = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<Settings["cfg"]> & { kind?: EngineKind } = {};
    if (o.kind === "ollama" || o.kind === "vllm" || o.kind === "gemini") out.kind = o.kind;
    if (typeof o.baseUrl === "string") out.baseUrl = o.baseUrl.slice(0, 200);
    if (typeof o.model === "string") out.model = o.model.slice(0, 100);
    // 옵션: 숫자는 0~2로 맞추고, null은 "서버 기본". 그 밖의 값은 버린다.
    if (o.temperature === null) out.temperature = null;
    else if (typeof o.temperature === "number") out.temperature = parseTemperature(String(o.temperature));
    const th = parseThinking(o.thinking);
    if (th) out.thinking = th;
    return out;
  } catch {
    return {};
  }
}

function save(s: Settings): void {
  try {
    const { baseUrl, model, temperature, thinking } = s.cfg;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ kind: s.kind, baseUrl, model, temperature, thinking }));
  } catch {
    /* 저장 불가여도 동작한다 */
  }
}

export interface SettingsPanel {
  root: HTMLElement;
  get(): Settings;
  /** 생성 가능 상태(연결 확인 통과 + 대화용 모델)인지 */
  isReady(): boolean;
  onChange(fn: () => void): void;
}

export function createSettingsPanel(
  setStatus: (r: ConnectionResult | null) => void,
  afterCheck?: () => void,
): SettingsPanel {
  const saved = loadSaved();
  const state: Settings = {
    kind: saved.kind ?? "ollama",
    cfg: {
      baseUrl: saved.baseUrl ?? OLLAMA_DEFAULTS.baseUrl,
      model: saved.model ?? OLLAMA_DEFAULTS.model,
      apiKey: undefined,
      temperature: saved.temperature === undefined ? DEFAULT_TEMPERATURE : saved.temperature,
      thinking: convertThinking(saved.thinking ?? DEFAULT_THINKING, (saved.kind ?? "ollama") === "gemini"),
    },
  };
  let ready = false;
  const listeners: (() => void)[] = [];
  const notify = () => listeners.forEach((f) => f());

  const select = el("select", { attrs: { id: "engine-kind", "aria-label": "엔진 종류" } });
  (Object.keys(KIND_LABEL) as EngineKind[]).forEach((k) => {
    const o = el("option", { text: KIND_LABEL[k], attrs: { value: k } });
    if (k === state.kind) o.selected = true;
    select.appendChild(o);
  });

  const mkInput = (id: string, value: string, type = "text", max = 200) =>
    el("input", { attrs: { id, type, value, maxlength: String(max), autocomplete: "off", spellcheck: "false" } });
  const baseUrl = mkInput("engine-url", state.cfg.baseUrl);
  const apiKey = mkInput("engine-key", "", "password", 300);
  const model = mkInput("engine-model", state.cfg.model, "text", 100);
  const temperature = mkInput("engine-temperature", state.cfg.temperature === null || state.cfg.temperature === undefined ? "" : String(state.cfg.temperature), "number", 6);
  temperature.setAttribute("min", "0");
  temperature.setAttribute("max", "2");
  temperature.setAttribute("step", "0.1");
  temperature.setAttribute("placeholder", "비우면 서버 기본");
  const thinking = el("select", { attrs: { id: "engine-thinking", "aria-label": "추론(thinking)" } });
  const thinkingHint = el("small");
  const urlHint = el("small");
  // 엔진에 맞는 추론 선택지와 안내로 다시 그린다. 값이 그 엔진에 없으면 가장 가까운 값으로 옮긴다.
  const renderKindParts = (kind: EngineKind, current: ThinkingChoice) => {
    const isGemini = kind === "gemini";
    const value = convertThinking(current, isGemini);
    thinking.replaceChildren(
      ...thinkingChoices(kind).map((c) => {
        const o = el("option", { text: c.label, attrs: { value: c.value } });
        if (c.value === value) o.selected = true;
        return o;
      }),
    );
    thinkingHint.textContent = THINKING_HINT[isGemini ? "gemini" : "other"];
    urlHint.textContent = URL_HINT[kind];
  };
  renderKindParts(state.kind, state.cfg.thinking ?? (state.kind === "gemini" ? DEFAULT_GEMINI_THINKING : DEFAULT_THINKING));
  const keyWarn = el("p", { cls: "key-warn", attrs: { role: "status" } });
  const checkBtn = el("button", { text: "연결 확인", attrs: { type: "button", id: "check-btn" } });
  const result = el("p", { cls: "check-result", attrs: { role: "status" } });
  const checkResult = createCheckResult((text, tone) => {
    result.textContent = text;
    result.className = tone ? `check-result ${tone}` : "check-result";
  });

  const row = (label: string, input: HTMLElement, hint?: string) =>
    el("label", { cls: "row" }, [
      el("span", { cls: "label", text: label }),
      input,
      hint ? el("small", { text: hint }) : null,
    ]);

  const optionsBox = el("div", { cls: "engine-options" }, [
    row("답변 온도 (temperature)", temperature, `기본 ${DEFAULT_TEMPERATURE}. 비우면 서버 기본값을 써요. 낮을수록 같은 질문에 비슷하게 답해요.`),
    el("label", { cls: "row" }, [el("span", { cls: "label", text: "추론(thinking)" }), thinking, thinkingHint]),
  ]);
  const details = el("div", { cls: "settings" }, [
    row("엔진", select),
    el("label", { cls: "row" }, [el("span", { cls: "label", text: "주소" }), baseUrl, urlHint]),
    row("접속 키 (선택)", apiKey, "키는 이 탭의 메모리에만 있고 저장되지 않아요."),
    keyWarn,
    row("생성 모델 (대화용)", model),
    // 온도·추론 옵션은 세 엔진 모두 쓴다(요청 모양만 다르다). 효과는 엔진에서 시험하기 전에는 알 수 없다.
    optionsBox,
    el("div", { cls: "row" }, [checkBtn]),
    result,
  ]);

  const sync = () => {
    state.kind = select.value as EngineKind;
    state.cfg = {
      baseUrl: baseUrl.value.trim(),
      apiKey: apiKey.value ? apiKey.value : undefined,
      model: model.value.trim(),
      temperature: parseTemperature(temperature.value),
      thinking: parseThinking(thinking.value) ?? (select.value === "gemini" ? DEFAULT_GEMINI_THINKING : DEFAULT_THINKING),
    };
    save(state);
    keyWarn.textContent = shouldWarnInsecureKey(state.cfg.baseUrl, !!state.cfg.apiKey) ? INSECURE_KEY_WARNING : "";
  };

  const invalidate = () => {
    ready = false;
    checkResult.invalidate(); // 이전 결과 문구("연결되었어요." 등)를 지운다
    sync();
    notify();
  };
  // 엔진을 바꾸면, 주소가 비었거나 이전 엔진의 기본값 그대로일 때만 새 엔진의 기본 주소·모델로 바꾼다(직접 넣은 값은 그대로 둔다).
  let prevKind = state.kind;
  select.addEventListener("input", () => {
    const next = select.value as EngineKind;
    const prev = KIND_DEFAULTS[prevKind];
    const url = baseUrl.value.trim();
    if (!url || url === prev.baseUrl) {
      baseUrl.value = KIND_DEFAULTS[next].baseUrl;
      model.value = KIND_DEFAULTS[next].model;
    } else if (model.value.trim() === prev.model) {
      model.value = KIND_DEFAULTS[next].model;
    }
    renderKindParts(next, parseThinking(thinking.value) ?? DEFAULT_THINKING);
    prevKind = next;
  });
  [select, baseUrl, apiKey, model, temperature, thinking].forEach((i) => i.addEventListener("input", invalidate));

  let checking = false;
  checkBtn.addEventListener("click", async () => {
    if (checking) return; // 연타 방지
    checking = true;
    checkBtn.disabled = true;
    sync();
    const token = checkResult.start();
    try {
      const r = await createAdapter(state.kind, state.cfg).checkConnection(state.cfg);
      // 확인하는 사이 설정이 바뀌었으면 이전 설정의 결과이므로 버린다.
      if (!checkResult.show(token, r.message, r.ok ? "ok" : "bad")) return;
      ready = r.ok;
      setStatus(r);
    } catch {
      if (!checkResult.show(token, "연결 확인 중 오류가 났어요.", "bad")) return;
      ready = false;
      setStatus(null);
    } finally {
      checking = false;
      checkBtn.disabled = false;
      afterCheck?.();
    }
  });

  sync();
  return {
    root: details,
    get: () => ({ kind: state.kind, cfg: { ...state.cfg } }),
    isReady: () => ready,
    onChange: (fn) => listeners.push(fn),
  };
}

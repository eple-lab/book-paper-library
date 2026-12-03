import { OLLAMA_DEFAULTS, createAdapter } from "../engines";
import type { ConnectionResult, EngineConfig, EngineKind } from "../engines";
import { INSECURE_KEY_WARNING, shouldWarnInsecureKey } from "../engines/key-safety";
import { createCheckResult } from "./check-result";
import { el } from "./dom";
import { createAutoOpen } from "./ollama-guide";

export interface Settings {
  kind: EngineKind;
  cfg: EngineConfig;
}

const KIND_LABEL: Record<EngineKind, string> = {
  ollama: "Ollama (내 컴퓨터)",
  vllm: "vLLM (ngrok)",
  gemini: "Gemini API (준비 중)",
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
    return out;
  } catch {
    return {};
  }
}

function save(s: Settings): void {
  try {
    const { baseUrl, model } = s.cfg;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ kind: s.kind, baseUrl, model }));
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

  const details = el("details", { cls: "settings" }, [
    el("summary", { text: "엔진 설정" }),
    row("엔진", select),
    row("주소", baseUrl),
    row("접속 키 (선택)", apiKey, "키는 이 탭의 메모리에만 있고 저장되지 않아요."),
    keyWarn,
    row("생성 모델 (대화용)", model),
    el("div", { cls: "row" }, [checkBtn]),
    result,
  ]);

  // 연결 확인이 실패하면 설정 패널을 펼친다. 사용자가 닫아도 새 실패가 있으면 다시 연다.
  const autoOpen = createAutoOpen();
  let programmatic = false;
  const setOpen = (open: boolean) => {
    if (details.open === open) return;
    programmatic = true;
    details.open = open;
  };
  details.addEventListener("toggle", () => {
    if (programmatic) programmatic = false;
    else autoOpen.userToggled();
  });

  const sync = () => {
    state.kind = select.value as EngineKind;
    state.cfg = {
      baseUrl: baseUrl.value.trim(),
      apiKey: apiKey.value ? apiKey.value : undefined,
      model: model.value.trim(),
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
  [select, baseUrl, apiKey, model].forEach((i) => i.addEventListener("input", invalidate));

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
      const act = autoOpen.onResult(r.ok);
      if (act === "open") setOpen(true);
      else if (act === "close") setOpen(false);
      setStatus(r);
    } catch {
      if (!checkResult.show(token, "연결 확인 중 오류가 났어요.", "bad")) return;
      ready = false;
      if (autoOpen.onResult(false) === "open") setOpen(true);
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

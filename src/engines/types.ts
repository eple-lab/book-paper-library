import type { ThinkingChoice } from "./options";

export interface EngineConfig {
  baseUrl: string;
  apiKey?: string;
  /** 답변 생성용 모델 */
  model: string;
  /** 답변 온도(모든 엔진). 없으면 기본 0.3, null이면 서버 기본(보내지 않음). */
  temperature?: number | null;
  /** 추론(thinking, 모든 엔진). Ollama·vLLM은 off/on/default(없으면 off), Gemini는 수준/default(없으면 minimal). "default"면 보내지 않는다. */
  thinking?: ThinkingChoice;
}

export type EngineKind = "ollama" | "vllm" | "gemini";

export interface ConnectionResult {
  ok: boolean;
  status?: number;
  /** 사용자에게 보여 줄 일반 안내 문구. 키·주소·경로를 넣지 않는다. */
  message: string;
  /** 배너 종류 */
  code?: "ok" | "unreachable" | "unauthorized" | "model-missing" | "embed-only-model" | "error" | "not-implemented";
}

export interface GenerateRequest {
  prompt: string;
  system?: string;
  signal: AbortSignal;
  /** 엔진이 옵션을 거절해 옵션 없이 다시 보냈을 때 알린다(화면에 한 줄 보이기용). */
  onNotice?: (message: string) => void;
}

export interface EngineAdapter {
  readonly kind: EngineKind;
  checkConnection(cfg: EngineConfig): Promise<ConnectionResult>;
  generate(req: GenerateRequest, onToken: (t: string) => void): Promise<void>;
}

/** 사용자에게 보이는 오류. message는 항상 일반 문구. */
export class EngineError extends Error {
  constructor(
    message: string,
    public readonly code: NonNullable<ConnectionResult["code"]>,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "EngineError";
  }
}

export const MSG = {
  unreachable: "엔진에 연결하지 못했어요. 엔진이 켜져 있는지, 주소가 맞는지, 허용 설정(OLLAMA_ORIGINS)이 되어 있는지 확인해 주세요.",
  unauthorized: "인증에 실패했어요. 접속 키를 다시 확인해 주세요.",
  unreachableRemote: "엔진에 연결하지 못했어요. 서버가 켜져 있는지, 주소가 맞는지 확인해 주세요. ngrok 주소는 서버를 다시 켜면 바뀔 수 있어요.",
  embedOnly: "이 모델은 임베딩 전용이라 대화에 쓸 수 없어요. 대화용 모델을 고르세요.",
  modelMissing: "선택한 모델이 엔진에 없어요. 모델 이름을 확인해 주세요.",
  generic: "엔진에서 오류가 났어요. 잠시 뒤 다시 시도해 주세요.",
  unreachableGemini: "Gemini API에 연결하지 못했어요. 인터넷 연결과 주소를 확인해 주세요.",
  keyRequired: "Gemini API는 접속 키(API 키)가 필요해요. 키를 넣고 다시 확인해 주세요.",
  rateLimited: "요청 한도를 넘었어요(429). 무료 키는 분당·하루 한도가 있어요. 잠시 뒤 다시 시도하거나 다른 모델을 써 보세요.",
  overloaded: "Gemini 서버가 붐벼요(503). 잠시 뒤 다시 시도하거나 다른 모델을 써 보세요.",
  notImplemented: "아직 구현되지 않은 엔진입니다.",
} as const;

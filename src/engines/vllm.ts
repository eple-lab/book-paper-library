import { MSG } from "./types";
import type { ConnectionResult, EngineAdapter, EngineConfig, GenerateRequest } from "./types";

/** ngrok 경고 페이지를 건너뛰는 헤더. 브라우저 요청에 붙인다(대화 전용, 임베딩은 쓰지 않는다). */
export const NGROK_SKIP_HEADER = { "ngrok-skip-browser-warning": "1" } as const;

/** vLLM(OpenAI 호환 /v1/chat/completions) — 이번 라운드는 빈 구현. */
export class VllmAdapter implements EngineAdapter {
  readonly kind = "vllm" as const;
  constructor(_cfg?: EngineConfig) {}
  async checkConnection(_cfg?: EngineConfig): Promise<ConnectionResult> {
    return { ok: false, message: MSG.notImplemented, code: "not-implemented" };
  }
  async generate(_req: GenerateRequest, _onToken: (t: string) => void): Promise<void> {
    throw new Error("vLLM 어댑터는 아직 구현되지 않았습니다.");
  }
}

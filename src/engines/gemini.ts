import { MSG } from "./types";
import type { ConnectionResult, EngineAdapter, EngineConfig, GenerateRequest } from "./types";

/** Gemini API — 이번 라운드는 빈 구현. */
export class GeminiAdapter implements EngineAdapter {
  readonly kind = "gemini" as const;
  constructor(_cfg?: EngineConfig) {}
  async checkConnection(_cfg?: EngineConfig): Promise<ConnectionResult> {
    return { ok: false, message: MSG.notImplemented, code: "not-implemented" };
  }
  async generate(_req: GenerateRequest, _onToken: (t: string) => void): Promise<void> {
    throw new Error("Gemini 어댑터는 아직 구현되지 않았습니다.");
  }
}

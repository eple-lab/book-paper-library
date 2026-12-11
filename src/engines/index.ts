import { GeminiAdapter } from "./gemini";
import { OllamaAdapter } from "./ollama";
import { VllmAdapter } from "./vllm";
import type { EngineAdapter, EngineConfig, EngineKind } from "./types";

export * from "./types";
export { OllamaAdapter, OLLAMA_DEFAULTS } from "./ollama";
export { VllmAdapter } from "./vllm";
export { GeminiAdapter, GEMINI_DEFAULTS } from "./gemini";

export function createAdapter(kind: EngineKind, cfg: EngineConfig): EngineAdapter {
  switch (kind) {
    case "ollama":
      return new OllamaAdapter(cfg);
    case "vllm":
      return new VllmAdapter(cfg);
    case "gemini":
      return new GeminiAdapter(cfg);
  }
}

export type EmbedPhase = "download" | "load" | "run";

export interface EmbedProgress {
  phase: EmbedPhase;
  loaded?: number;
  total?: number;
  /** 브라우저 캐시에서 읽었는지 */
  cached?: boolean;
}

/** 브라우저 질문 임베딩. 실제 구현(Transformers.js 토크나이저 + ONNX WASM)은 이 인터페이스를 따른다. */
export interface QueryEmbedder {
  /** 접두어는 호출하는 쪽이 붙이지 않는다. 구현이 prefix를 적용한다. */
  embedQuery(question: string, onProgress?: (p: EmbedProgress) => void): Promise<number[]>;
  /** 선택: 모델을 미리 받아 둔다. 없으면 첫 질문 때 받는다. */
  preload?(onProgress?: (p: EmbedProgress) => void): Promise<void>;
}

export interface Vectorstore {
  model: string;
  dimensions: number;
  docPrefix: string;
  vectors: Record<string, number[]>;
}

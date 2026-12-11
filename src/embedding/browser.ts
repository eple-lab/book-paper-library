import { AutoTokenizer, env as hfEnv } from "@huggingface/transformers";
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { meanPoolNormalize } from "./pooling";
import { DEFAULT_QUERY_PREFIX, withPrefix } from "./prefix";
import type { EmbedProgress, QueryEmbedder } from "./types";

import { EMBED_MODEL_REPO } from "./config";

export const MODEL_REPO = EMBED_MODEL_REPO;
const BASE = `https://huggingface.co/${MODEL_REPO}/resolve/main`;
const MODEL_FILE = "model_no_gather_q4.onnx";
const DATA_FILE = "model_no_gather_q4.onnx_data";
const CACHE_NAME = "bpl-embedding-v1";
const MAX_TOKENS = 512;

/** 진행률을 알리며 파일을 받고 Cache API에 저장한다. 두 번째부터는 캐시에서 읽는다. */
async function fetchCached(
  url: string,
  onChunk: (loaded: number, total: number, cached: boolean) => void,
): Promise<Uint8Array> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(url);
    if (hit) {
      const buf = new Uint8Array(await hit.arrayBuffer());
      onChunk(buf.length, buf.length, true);
      return buf;
    }
  } catch {
    cache = null; // 캐시를 못 쓰는 환경 (비공개 창 등)
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error("download failed");
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    onChunk(loaded, total, false);
  }
  const out = new Uint8Array(loaded);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  if (cache) {
    try {
      await cache.put(url, new Response(out));
    } catch {
      /* 용량 부족이면 캐시 없이 계속 */
    }
  }
  return out;
}

type Tokenizer = Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>>;

export class BrowserEmbedder implements QueryEmbedder {
  private ready: Promise<{ tokenizer: Tokenizer; session: ort.InferenceSession }> | null = null;
  // 미리 받기와 첫 질문이 겹쳐도 둘 다 진행률을 받도록 듣는 쪽을 모아 둔다.
  private listeners = new Set<(p: EmbedProgress) => void>();
  private last: EmbedProgress | null = null;

  constructor(private queryPrefix: string = DEFAULT_QUERY_PREFIX) {}

  private load(listener: (p: EmbedProgress) => void) {
    this.listeners.add(listener);
    if (this.last) listener(this.last);
    const report = (p: EmbedProgress) => {
      this.last = p;
      for (const l of this.listeners) l(p);
    };
    if (!this.ready) {
      this.ready = (async () => {
        hfEnv.allowLocalModels = false;
        ort.env.wasm.wasmPaths = { wasm: wasmUrl };
        ort.env.wasm.numThreads = 1;
        report({ phase: "load" });
        const tokenizer = await AutoTokenizer.from_pretrained(MODEL_REPO);
        const sizes = { model: [0, 0], data: [0, 0] };
        let cached = true;
        const emit = () => {
          const loaded = sizes.model[0] + sizes.data[0];
          const total = sizes.model[1] + sizes.data[1];
          report({ phase: "download", loaded, total, cached });
        };
        const [model, data] = await Promise.all([
          fetchCached(`${BASE}/onnx/${MODEL_FILE}`, (l, t, c) => {
            sizes.model = [l, t];
            cached = cached && c;
            emit();
          }),
          fetchCached(`${BASE}/onnx/${DATA_FILE}`, (l, t, c) => {
            sizes.data = [l, t];
            cached = cached && c;
            emit();
          }),
        ]);
        report({ phase: "load" });
        const session = await ort.InferenceSession.create(model, {
          executionProviders: ["wasm"],
          externalData: [{ path: DATA_FILE, data }],
        });
        return { tokenizer, session };
      })();
      // 실패하면 다음 질문에서 다시 시도할 수 있게 비운다.
      this.ready.catch(() => {
        this.ready = null;
      });
    }
    const done = () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.last = null;
    };
    this.ready.then(done, done);
    return this.ready;
  }

  /** 연결 확인이 끝나면 뒤에서 모델을 미리 받아 둔다(첫 질문 대기 줄이기). */
  async preload(onProgress?: (p: EmbedProgress) => void): Promise<void> {
    await this.load(onProgress ?? (() => {}));
  }

  async embedQuery(question: string, onProgress?: (p: EmbedProgress) => void): Promise<number[]> {
    const { tokenizer, session } = await this.load(onProgress ?? (() => {}));
    onProgress?.({ phase: "run" });
    const enc = tokenizer(withPrefix(question, this.queryPrefix), {
      padding: true,
      truncation: true,
      max_length: MAX_TOKENS,
    }) as unknown as {
      input_ids: { data: BigInt64Array; dims: number[] };
      attention_mask: { data: BigInt64Array; dims: number[] };
    };
    const feeds: Record<string, ort.Tensor> = {
      input_ids: new ort.Tensor("int64", enc.input_ids.data, enc.input_ids.dims),
      attention_mask: new ort.Tensor("int64", enc.attention_mask.data, enc.attention_mask.dims),
    };
    const out = await session.run(feeds);
    const hidden = out["last_hidden_state"];
    if (!hidden) throw new Error("missing last_hidden_state");
    const [vec] = meanPoolNormalize(hidden.data as Float32Array, hidden.dims, enc.attention_mask.data);
    return vec;
  }
}

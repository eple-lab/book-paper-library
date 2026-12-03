// ONNX 임베딩 공용 라이브러리.
// onnxruntime-web WASM 단일 스레드 + @huggingface/transformers AutoTokenizer로
// embeddinggemma-300m-ONNX (model_no_gather_q4.onnx + 외부 가중치 .onnx_data)를 로드한다.
// last_hidden_state에서 attention_mask로 패딩을 제외한 평균 후 L2 정규화한 벡터를 돌려준다.
// 모델 폴더는 환경변수 ONNX_MODEL_DIR로 받는다(코드에 경로를 두지 않는다).
// 모델 폴더 안에는 onnx/model_no_gather_q4.onnx, onnx/model_no_gather_q4.onnx_data,
// 토크나이저 파일(tokenizer.json 등)이 있어야 한다.
import * as ort from "onnxruntime-web";
import { AutoTokenizer, env } from "@huggingface/transformers";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const QUERY_PREFIX = "task: search result | query: ";
export const DOC_PREFIX = "title: none | text: ";

const MODEL_ENV = "ONNX_MODEL_DIR";
const ONNX_SUBDIR = "onnx";
const MODEL_FILE = "model_no_gather_q4.onnx";
const MODEL_DATA_FILE = `${MODEL_FILE}_data`; // model_no_gather_q4.onnx_data

env.allowRemoteModels = false; // 원격 모델 다운로드 금지, 로컬 폴더만 사용
ort.env.wasm.numThreads = 1; // WASM 단일 스레드

let session;
let tokenizer;

function modelDir() {
  const dir = process.env[MODEL_ENV];
  if (!dir || dir.trim() === "") {
    console.error(`환경변수 ${MODEL_ENV}이(가) 설정되지 않았습니다. ONNX 임베딩 모델 폴더 경로를 환경변수로 지정하세요.`);
    process.exit(1);
  }
  return dir;
}

async function ready() {
  if (session) return;
  const dir = modelDir();
  const onnxDir = join(dir, ONNX_SUBDIR);
  let core;
  let data;
  try {
    core = readFileSync(join(onnxDir, MODEL_FILE));
  } catch {
    console.error(`모델 파일을 읽을 수 없습니다: ${MODEL_FILE} (${MODEL_ENV}의 onnx 폴더를 확인하세요).`);
    process.exit(1);
  }
  try {
    data = readFileSync(join(onnxDir, MODEL_DATA_FILE));
  } catch {
    console.error(`모델 외부 가중치를 읽을 수 없습니다: ${MODEL_DATA_FILE} (${MODEL_ENV}의 onnx 폴더를 확인하세요).`);
    process.exit(1);
  }
  try {
    session = await ort.InferenceSession.create(core, {
      executionProviders: ["wasm"],
      externalData: [{ path: MODEL_DATA_FILE, data }],
    });
    tokenizer = await AutoTokenizer.from_pretrained(dir, { local_files_only: true });
  } catch {
    console.error(`ONNX 모델·토크나이저를 불러오지 못했습니다 (${MODEL_ENV}의 모델 폴더를 확인하세요).`);
    process.exit(1);
  }
}

// 브라우저 참조 구현과 같은 방식: last_hidden_state → attention_mask로 패딩 제외 평균 → L2 정규화
export async function embed(text) {
  await ready();
  const { input_ids, attention_mask } = await tokenizer(text);
  const out = await session.run({ input_ids, attention_mask });
  const hs = out.last_hidden_state;
  const [, seq, hid] = hs.dims;
  const acc = new Float64Array(hid);
  let cnt = 0;
  for (let s = 0; s < seq; s++) {
    const w = Number(attention_mask.data[s]);
    cnt += w;
    if (!w) continue;
    for (let h = 0; h < hid; h++) acc[h] += hs.data[s * hid + h];
  }
  let norm = 0;
  for (let h = 0; h < hid; h++) { acc[h] /= cnt; norm += acc[h] * acc[h]; }
  norm = Math.sqrt(norm);
  return Array.from(acc, (v) => v / norm);
}

// L2 정규화된 벡터끼리는 내적 = 코사인 유사도
export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

// 청크 JSON을 로컬 ONNX 임베딩 모델(onnx-community/embeddinggemma-300m-ONNX)로 임베딩해
// 정적 벡터스토어 파일을 만든다. (기존 Ollama 방식에서 재작성)
// 사용: node scripts/build-vectorstore.mjs   (인자 없음; 모델 폴더는 환경변수 ONNX_MODEL_DIR)
//   입력: public/data/chunks.json  출력: public/data/vectorstore.json
//   형태: { model, dimensions, docPrefix, createdAt, items: [{ id, hash, vector }] }
//   hash = 청크 text의 SHA-256 앞 12자리(청크 변경 확인용), vector = 소수 6자리 반올림.
//   문서는 DOC_PREFIX + text를 임베딩한다. (docs/03-architecture.md 8장 참고)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { embed, DOC_PREFIX } from "./embed-lib.mjs";

const MODEL = "onnx-community/embeddinggemma-300m-ONNX";
const DIMENSIONS = 768;
const MIN_TEXT_LENGTH = 120;

const inFile = "public/data/chunks.json";
const outFile = "public/data/vectorstore.json";

// --- 입력 검사 (기존 스크립트의 습관 유지) ---
let chunks;
try {
  chunks = JSON.parse(readFileSync(inFile, "utf8"));
} catch {
  console.error("청크 파일을 읽을 수 없습니다(파일이 없거나 JSON 형식이 아닙니다).");
  process.exit(1);
}
if (!Array.isArray(chunks) || chunks.length === 0) {
  console.error("청크 배열이 비어 있거나 형식이 틀렸습니다.");
  process.exit(1);
}
const ids = new Set();
for (const c of chunks) {
  if (typeof c.id !== "string" || typeof c.text !== "string" || c.text.length < MIN_TEXT_LENGTH) {
    console.error(`청크 검사 실패: ${c.id ?? "(id 없음)"} — id 문자열과 ${MIN_TEXT_LENGTH}자 이상 text가 필요합니다.`);
    process.exit(1);
  }
  if (ids.has(c.id)) {
    console.error(`중복 id: ${c.id}`);
    process.exit(1);
  }
  ids.add(c.id);
}

// --- 임베딩 ---
const round = (v) => v.map((x) => Math.round(x * 1e6) / 1e6);
const items = [];
for (const c of chunks) {
  const vector = round(await embed(DOC_PREFIX + c.text));
  if (vector.length !== DIMENSIONS) {
    console.error(`임베딩 차원이 ${DIMENSIONS}이(가) 아닙니다: ${c.id} (${vector.length})`);
    process.exit(1);
  }
  items.push({
    id: c.id,
    hash: createHash("sha256").update(c.text).digest("hex").slice(0, 12),
    vector,
  });
}

const store = {
  model: MODEL,
  dimensions: DIMENSIONS,
  docPrefix: DOC_PREFIX,
  createdAt: new Date().toISOString(),
  items,
};
writeFileSync(outFile, JSON.stringify(store) + "\n");
console.log(`완료: ${items.length}개, ${DIMENSIONS}차원, 모델 ${MODEL} -> ${outFile}`);

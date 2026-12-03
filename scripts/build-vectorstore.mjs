// 청크 JSON을 Ollama로 임베딩해 정적 벡터스토어 파일을 만든다.
// 사용: node scripts/build-vectorstore.mjs <chunks.json> <out.json> [--model embeddinggemma-2:270m] [--base http://localhost:11434] [--doc-prefix "title: none | text: "]
// 한국어는 Node가 UTF-8 JSON으로 보낸다(터미널 curl로 직접 보내지 않는다).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const pos = args.filter((a, i) => !a.startsWith("--") && !(args[i - 1] ?? "").startsWith("--"));
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : def;
};

const [inFile, outFile] = pos;
if (!inFile || !outFile) {
  console.error("사용법: node scripts/build-vectorstore.mjs <chunks.json> <out.json> [--model M] [--base URL] [--doc-prefix P]");
  process.exit(1);
}
const model = opt("model", "embeddinggemma-2:270m");
const base = opt("base", "http://localhost:11434").replace(/\/+$/, "");
const docPrefix = opt("doc-prefix", "");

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
  if (typeof c.id !== "string" || typeof c.text !== "string" || c.text.length < 120) {
    console.error(`청크 검사 실패: ${c.id ?? "(id 없음)"} — id 문자열과 120자 이상 text가 필요합니다.`);
    process.exit(1);
  }
  if (ids.has(c.id)) {
    console.error(`중복 id: ${c.id}`);
    process.exit(1);
  }
  ids.add(c.id);
}

const res = await fetch(`${base}/api/embed`, {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ model, input: chunks.map((c) => docPrefix + c.text) }),
});
if (!res.ok) {
  console.error(`임베딩 요청 실패: HTTP ${res.status}`);
  process.exit(1);
}
const { embeddings } = await res.json();
if (!Array.isArray(embeddings) || embeddings.length !== chunks.length) {
  console.error("응답의 벡터 개수가 청크 개수와 다릅니다.");
  process.exit(1);
}

const dimensions = embeddings[0].length;
const round = (v) => v.map((x) => Math.round(x * 1e6) / 1e6);
const store = {
  model,
  dimensions,
  docPrefix,
  createdAt: new Date().toISOString(),
  items: chunks.map((c, i) => ({
    id: c.id,
    hash: createHash("sha256").update(c.text).digest("hex").slice(0, 12),
    vector: round(embeddings[i]),
  })),
};
writeFileSync(outFile, JSON.stringify(store) + "\n");
console.log(`완료: ${store.items.length}개, ${dimensions}차원, 모델 ${model} -> ${outFile}`);

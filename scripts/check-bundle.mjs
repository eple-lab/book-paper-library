// 빌드 결과(dist/)에 비밀값 패턴과 허용 목록 밖의 접속 주소가 없는지 본다. 발견하면 종료 코드 1.
// 실행: npm run build && node scripts/check-bundle.mjs   (npm run check 에 포함)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { scanLine } from "./patterns.mjs";

const DIST = process.argv[2] ?? "dist";
const TEXT_EXT = /\.(js|mjs|css|html|json|map|txt|svg)$/i;
// 주소 검사는 실행 코드만. data/*.json 의 출처 링크는 코퍼스 자료라 제외한다(비밀값 패턴은 json도 검사).
const CODE_EXT = /\.(js|mjs|css|html)$/i;

// 허용하는 접속 주소(호스트[:포트]). 이유를 반드시 적는다.
const ALLOWED_HOSTS = new Map([
  ["localhost:11434", "Ollama 기본 주소(사용자 PC의 엔진)"],
  ["localhost:5173", "Ollama 안내 화면의 예시 주소(Vite 개발 서버 기본 주소, 사용자 PC 안에서만 의미 있음)"],
  ["127.0.0.1:11434","Ollama 기본 주소(루프백 표기)"],
  ["generativelanguage.googleapis.com", "Gemini API 기본 주소(사용자가 키를 넣고 고를 때만 브라우저가 직접 부름)"],
  ["huggingface.co", "임베딩 모델 파일 다운로드(D13, 브라우저가 직접 받음)"],
  ["cdn.jsdelivr.net", "onnxruntime-web이 WASM 파일을 받는 기본 주소(라이브러리 내장)"],
  // 아래는 라이브러리 주석에 적힌 문서 링크로, 실행 중 접속하지 않는다.
  ["web.dev", "라이브러리 주석의 문서 링크"],
  ["rolldown.rs", "빌드 도구 경고 문구의 문서 링크"],
  ["github.com", "라이브러리 주석의 링크"],
  ["gist.github.com", "라이브러리 주석의 링크"],
  ["developer.mozilla.org", "라이브러리 주석의 문서 링크"],
]);

// 줄 단위 예외. 이유를 반드시 적는다.
const ALLOW_TEXT = [
  { text: /HOME:`[/]home[/]web_user`/g, reason: "onnxruntime WASM 가상 홈 폴더(실제 사용자 폴더 아님)" },
  { text: /(["'`])ngrok(?:-free)?[.](?:app|dev|io)/g, reason: "vLLM 어댑터의 터널 도메인 접미사 목록(공개된 서비스 도메인, 개인 주소 아님). 따옴표로 감싼 접미사만 허용하며 서브도메인이 붙은 주소는 여전히 걸린다" },
];

const URL_RE = /\b(?:https?|wss?):\/\/([A-Za-z0-9._-]+(?::\d+)?)/g;
// 접속 주소처럼 쓰인 IP(:// 나 따옴표 바로 뒤)만 본다. 루프백은 허용.
const IP_RE = /(?:\/\/|["'`])((?:\d{1,3}\.){3}\d{1,3})(?::\d+)?["'`/]/g;

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

let files;
try {
  files = walk(DIST).filter((f) => TEXT_EXT.test(f));
} catch {
  console.error(`[번들 검사 실패] ${DIST}/ 가 없습니다. 먼저 npm run build 를 하세요.`);
  process.exit(1);
}

const hits = [];
for (const f of files) {
  const lines = readFileSync(f, "utf8").split(/\r?\n/);
  lines.forEach((line, i) => {
    const names = scanLine(line, ALLOW_TEXT.map((a) => a.text));
    if (names.length) hits.push(`${f}:${i + 1} [${names.join(", ")}]`);
    if (!CODE_EXT.test(f)) return;
    for (const m of line.matchAll(URL_RE)) {
      if (!ALLOWED_HOSTS.has(m[1].toLowerCase())) hits.push(`${f}:${i + 1} [허용 목록 밖 주소]`);
    }
    for (const m of line.matchAll(IP_RE)) {
      if (m[1] !== "127.0.0.1" && m[1] !== "0.0.0.0") hits.push(`${f}:${i + 1} [하드코딩 IP]`);
    }
  });
}

if (hits.length > 0) {
  console.error("[번들 검사 실패] 아래 위치에서 문제가 발견됐습니다(내용은 출력하지 않음).");
  for (const h of [...new Set(hits)].slice(0, 50)) console.error("  " + h);
  console.error("의도한 주소면 scripts/check-bundle.mjs 의 ALLOWED_HOSTS 에 이유와 함께 추가하세요.");
  process.exit(1);
}
console.log(`[번들 검사 통과] ${files.length}개 파일`);

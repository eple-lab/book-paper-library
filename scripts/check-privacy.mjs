// 추적 파일 전체에서 개인정보·비밀값 패턴을 찾는다. 발견하면 종료 코드 1.
// 실행: node scripts/check-privacy.mjs   (npm run check 에 포함)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { scanLine } from "./patterns.mjs";

// 검사에서 뺄 파일: 훅 파일은 패턴 글자를 담고 있고, 잠금 파일은 해시 문자열이 많다.
const SKIP_FILE = [/^\.githooks\//, /^package-lock\.json$/];
// 글자가 아닌 파일(이미지 등)은 건너뛴다.
const BINARY_EXT = /\.(png|jpe?g|gif|webp|ico|wasm|woff2?|zip|pdf|onnx)$/i;

// 예외: 반드시 이유를 적는다. file 은 경로 정규식, line 은 걸린 줄의 정규식.
// 예) { file: /^docs\//, line: /user@example\.com/, reason: "문서 예시용 가짜 주소" }
const ALLOW = [
  { file: /\.(md|ts|json)$/, line: /@(?:example\.com|example\.org)\b/, reason: "RFC 2606 예약 도메인: 예시용 가짜 주소" },
  { file: /^docs\//, line: /ngr.?ok/i, reason: "문서가 터널 서비스를 설명하는 글(실제 주소 아님)" },
  { file: /^src\/engines\/vllm\.ts$/, line: /ngr.?ok/i, reason: "터널 경고 페이지 건너뛰기 헤더 이름(주소 아님)" },
];

const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean)
  .filter((f) => !SKIP_FILE.some((r) => r.test(f)) && !BINARY_EXT.test(f));

const hits = [];
for (const f of files) {
  let text;
  try {
    text = readFileSync(f, "utf8");
  } catch {
    continue; // 지워졌거나 읽을 수 없는 파일
  }
  text.split(/\r?\n/).forEach((line, i) => {
    const names = scanLine(line);
    if (names.length === 0) return;
    if (ALLOW.some((a) => a.file.test(f) && a.line.test(line))) return;
    hits.push(`${f}:${i + 1} [${names.join(", ")}]`);
  });
}

if (hits.length > 0) {
  console.error("[개인정보 검사 실패] 아래 위치에서 패턴이 발견됐습니다(내용은 출력하지 않음).");
  for (const h of hits) console.error("  " + h);
  console.error("진짜 문제면 고치고, 아니라면 scripts/check-privacy.mjs 의 ALLOW 에 이유와 함께 추가하세요.");
  process.exit(1);
}
console.log(`[개인정보 검사 통과] ${files.length}개 파일`);

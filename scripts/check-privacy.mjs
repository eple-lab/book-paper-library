// 추적 파일 전체에서 개인정보·비밀값 패턴을 찾는다. 발견하면 종료 코드 1.
// 실행: node scripts/check-privacy.mjs   (npm run check 에 포함)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { scanLine } from "./patterns.mjs";

// 검사에서 뺄 파일: 훅 파일은 패턴 글자를 담고 있고, 잠금 파일은 해시 문자열이 많다.
const SKIP_FILE = [/^\.githooks\//, /^package-lock\.json$/];
// 글자가 아닌 파일(이미지 등)은 건너뛴다.
const BINARY_EXT = /\.(png|jpe?g|gif|webp|ico|wasm|woff2?|zip|pdf|onnx)$/i;

// 예외: 반드시 이유를 적는다. file 은 경로 정규식, text 는 "빼 줄 부분 문자열"의 정규식(g 필수).
// 줄 전체가 아니라 맞은 부분만 지우고 검사하므로, 같은 줄의 다른 값은 그대로 걸린다.
// 예) { file: /^docs\//, text: /user@example[.]com/g, reason: "문서 예시용 가짜 주소" }
const ALLOW = [
  { file: /[.](md|ts|json)$/, text: /[A-Za-z0-9._%+-]+@example[.](?:com|org)\b/g, reason: "RFC 2606 예약 도메인: 예시용 가짜 주소" },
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
    const strip = ALLOW.filter((a) => a.file.test(f)).map((a) => a.text);
    const names = scanLine(line, strip);
    if (names.length === 0) return;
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

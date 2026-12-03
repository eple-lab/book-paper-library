// 개인정보·비밀값 패턴. check-privacy.mjs와 check-bundle.mjs가 같이 쓴다. Node 내장만 사용.
// 패턴 글자가 이 파일 자신에게 걸리지 않도록 일부는 조각을 이어 붙여 만든다.
// 역슬래시는 정규식에서 \x5c 로 적는다(Windows 경로의 \ 와 / 를 모두 구분자로 본다).
export const SECRET_PATTERNS = [
  { name: "이메일", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:[.][A-Za-z0-9-]+)*[.][A-Za-z]{2,}/ },
  { name: "Windows 사용자 폴더", re: /[A-Za-z]:[/\x5c]+Users[/\x5c]+[^/\x5c\s"']+/i },
  { name: "macOS 사용자 폴더", re: /[/]Users[/][^/\s"']+/ },
  { name: "Linux 홈 폴더", re: /[/]home[/][^/\s"']+/ },
  { name: "GitHub 토큰", re: /(?:ghp_|gho_|ghs_|github_pat_)[A-Za-z0-9_]{8,}/ },
  { name: "sk- 키", re: /\bsk-[A-Za-z0-9_-]{8,}/ },
  { name: "AWS 키", re: /\bAKIA[A-Z0-9]{8,}/ },
  { name: "Google API 키", re: /\bAIza[A-Za-z0-9_-]{8,}/ },
  { name: "JWT", re: /eyJ[A-Za-z0-9_-]{10,}[.][A-Za-z0-9_-]{5,}/ },
  { name: "터널 주소", re: new RegExp("ngr" + "ok(?:-free)?[.](?:io|app|dev)", "i") },
];

// 한 줄이 어떤 패턴에 걸리는지 이름 목록으로 돌려준다.
// stripAllowed 가 있으면 그 정규식에 맞는 부분 문자열만 지우고 검사한다(같은 줄의 다른 값은 그대로 검사).
export function scanLine(line, stripAllowed = []) {
  let text = line;
  for (const re of stripAllowed) text = text.replace(re, " ");
  return SECRET_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.name);
}

import { describe, it, expect } from "vitest";
import {
  detectOs,
  shouldShowOriginGuide,
  sanitizeOrigin,
  buildOriginGuides,
  createAutoOpen,
  CHECK_STEPS,
  ORIGIN_PLACEHOLDER,
} from "./ollama-guide";

const WIN_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const MAC_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const LINUX_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";

describe("detectOs", () => {
  it("userAgentData.platform을 가장 먼저 쓴다", () => {
    expect(detectOs({ userAgentData: { platform: "Windows" } })).toBe("windows");
    expect(detectOs({ userAgentData: { platform: "macOS" } })).toBe("mac");
    expect(detectOs({ userAgentData: { platform: "Linux" } })).toBe("linux");
  });

  it("userAgentData가 없으면 navigator.platform으로 판별한다", () => {
    expect(detectOs({ platform: "Win32" })).toBe("windows");
    expect(detectOs({ platform: "MacIntel" })).toBe("mac");
    expect(detectOs({ platform: "Linux x86_64" })).toBe("linux");
  });

  it("platform도 없으면 userAgent로 판별한다", () => {
    expect(detectOs({ userAgent: WIN_UA })).toBe("windows");
    expect(detectOs({ userAgent: MAC_UA })).toBe("mac");
    expect(detectOs({ userAgent: LINUX_UA })).toBe("linux");
  });

  it("우선순위: userAgentData가 platform/userAgent보다 우선한다", () => {
    expect(detectOs({ userAgentData: { platform: "Linux" }, platform: "Win32", userAgent: WIN_UA })).toBe("linux");
    expect(detectOs({ platform: "MacIntel", userAgent: WIN_UA })).toBe("mac");
  });

  it("userAgentData.platform이 빈 문자열이면 다음 단계로 넘어간다", () => {
    expect(detectOs({ userAgentData: { platform: "" }, platform: "Win32" })).toBe("windows");
    expect(detectOs({ userAgentData: { platform: "" }, userAgent: LINUX_UA })).toBe("linux");
  });

  it("iPhone과 Android는 unknown이다 (Mac/Linux 문자열이 들어 있어도)", () => {
    expect(detectOs({ userAgent: IPHONE_UA })).toBe("unknown");
    expect(detectOs({ userAgent: ANDROID_UA })).toBe("unknown");
  });

  it("값이 없거나 판별할 수 없으면 unknown이다", () => {
    expect(detectOs(undefined)).toBe("unknown");
    expect(detectOs(null)).toBe("unknown");
    expect(detectOs({})).toBe("unknown");
    expect(detectOs({ platform: "" })).toBe("unknown");
    expect(detectOs({ platform: 42 } as never)).toBe("unknown");
    expect(detectOs({ userAgentData: { platform: 42 } } as never)).toBe("unknown");
    expect(detectOs({ userAgent: 42 } as never)).toBe("unknown");
  });

  it("Darwin은 mac이다 (darwin 안의 win에 속지 않는다)", () => {
    expect(detectOs({ platform: "Darwin" })).toBe("mac");
  });
});

describe("shouldShowOriginGuide", () => {
  it("연결 불가(unreachable)일 때만 true", () => {
    expect(shouldShowOriginGuide({ ok: false, code: "unreachable" } as never)).toBe(true);
  });

  it("연결 성공이면 false", () => {
    expect(shouldShowOriginGuide({ ok: true } as never)).toBe(false);
  });

  it("다른 실패 코드는 false", () => {
    for (const code of ["unauthorized", "model-missing", "embed-only-model", "error", "not-implemented"]) {
      expect(shouldShowOriginGuide({ ok: false, code } as never)).toBe(false);
    }
  });

  it("결과가 없거나 code가 없으면 false", () => {
    expect(shouldShowOriginGuide(null)).toBe(false);
    expect(shouldShowOriginGuide(undefined)).toBe(false);
    expect(shouldShowOriginGuide({ ok: false } as never)).toBe(false);
  });
});

describe("sanitizeOrigin", () => {
  it("정상 origin은 그대로 돌려준다", () => {
    expect(sanitizeOrigin("https://eple-lab.github.io")).toBe("https://eple-lab.github.io");
    expect(sanitizeOrigin("http://localhost:5173")).toBe("http://localhost:5173");
    expect(sanitizeOrigin("http://127.0.0.1:8080")).toBe("http://127.0.0.1:8080");
  });

  it("와일드카드 *는 예시 주소로 바꾼다", () => {
    expect(sanitizeOrigin("*")).toBe(ORIGIN_PLACEHOLDER);
  });

  it("따옴표, 공백, 줄바꿈, 셸 특수문자가 있으면 예시 주소로 바꾼다", () => {
    const hostile = [
      'http://a.com"; rm -rf /',
      "https://a.com evil",
      "https://a.com\nrm -rf /",
      "https://a.com`whoami`",
      "https://a.com$(whoami)",
      "https://a.com;whoami",
      "https://a.com&whoami",
    ];
    for (const h of hostile) {
      expect(sanitizeOrigin(h)).toBe(ORIGIN_PLACEHOLDER);
    }
  });

  it("경로, 스킴이 다르거나 위험한 값은 예시 주소로 바꾼다", () => {
    expect(sanitizeOrigin("https://a.com/x")).toBe(ORIGIN_PLACEHOLDER);
    expect(sanitizeOrigin("javascript:alert(1)")).toBe(ORIGIN_PLACEHOLDER);
    expect(sanitizeOrigin("<script>")).toBe(ORIGIN_PLACEHOLDER);
  });

  it("문자열이 아닌 값은 예시 주소로 바꾼다", () => {
    expect(sanitizeOrigin(null)).toBe(ORIGIN_PLACEHOLDER);
    expect(sanitizeOrigin(undefined)).toBe(ORIGIN_PLACEHOLDER);
    expect(sanitizeOrigin(5)).toBe(ORIGIN_PLACEHOLDER);
    expect(sanitizeOrigin({})).toBe(ORIGIN_PLACEHOLDER);
  });

  it("200자를 넘으면 예시 주소로 바꾼다", () => {
    const long = "https://" + "a".repeat(200) + ".com";
    expect(long.length).toBeGreaterThan(200);
    expect(sanitizeOrigin(long)).toBe(ORIGIN_PLACEHOLDER);
  });

  it("결과에는 절대 큰따옴표가 들어가지 않는다", () => {
    const inputs: unknown[] = [
      'http://a.com"; rm -rf /',
      '"',
      'https://a.com"',
      "*",
      null,
      "https://eple-lab.github.io",
    ];
    for (const i of inputs) {
      expect(sanitizeOrigin(i)).not.toContain('"');
    }
  });
});

describe("buildOriginGuides", () => {
  const ORIGIN = "https://eple-lab.github.io";

  it("Windows 명령은 setx 한 줄이다", () => {
    const g = buildOriginGuides(ORIGIN);
    expect(g.windows.commands).toEqual([`setx OLLAMA_ORIGINS "${ORIGIN}"`]);
  });

  it("macOS 명령은 launchctl setenv 한 줄이다", () => {
    const g = buildOriginGuides(ORIGIN);
    expect(g.mac.commands).toEqual([`launchctl setenv OLLAMA_ORIGINS "${ORIGIN}"`]);
  });

  it("Linux 명령은 systemctl edit, Environment 줄, restart를 포함한다", () => {
    const g = buildOriginGuides(ORIGIN);
    const joined = g.linux.commands.join("\n");
    expect(joined).toContain("sudo systemctl edit ollama.service");
    expect(joined).toContain("[Service]");
    expect(joined).toContain(`Environment="OLLAMA_ORIGINS=${ORIGIN}"`);
    expect(joined).toContain("sudo systemctl restart ollama");
  });

  it("생성된 명령 어디에도 *가 없다", () => {
    const g = buildOriginGuides("*");
    for (const k of ["windows", "mac", "linux"] as const) {
      expect(g[k].commands.join("\n")).not.toContain("*");
    }
  });

  it("적대적인 origin은 예시 주소로 바뀌고 원문은 명령에 들어가지 않는다", () => {
    const hostile = 'http://x.com"; calc';
    const g = buildOriginGuides(hostile);
    for (const k of ["windows", "mac", "linux"] as const) {
      const text = g[k].commands.join("\n");
      expect(text).toContain(ORIGIN_PLACEHOLDER);
      expect(text).not.toContain("calc");
      expect(text).not.toContain("x.com");
    }
  });

  it("각 안내에는 os, title, after가 있다", () => {
    const g = buildOriginGuides(ORIGIN);
    expect(g.windows.os).toBe("windows");
    expect(g.mac.os).toBe("mac");
    expect(g.linux.os).toBe("linux");
    for (const k of ["windows", "mac", "linux"] as const) {
      expect(typeof g[k].title).toBe("string");
      expect(g[k].title.length).toBeGreaterThan(0);
      expect(typeof g[k].after).toBe("string");
      expect(g[k].after.length).toBeGreaterThan(0);
    }
  });
});

describe("createAutoOpen", () => {
  it("첫 실패에서 연다", () => {
    const a = createAutoOpen();
    expect(a.onResult(false)).toBe("open");
  });

  it("실패 없이 성공하면 유지한다", () => {
    const a = createAutoOpen();
    expect(a.onResult(true)).toBe("keep");
  });

  it("실패 후 성공하고 사용자가 손대지 않았으면 닫는다", () => {
    const a = createAutoOpen();
    a.onResult(false);
    expect(a.onResult(true)).toBe("close");
  });

  it("실패 후 사용자가 조작했으면 성공해도 유지한다 (사용자 선택 존중)", () => {
    const a = createAutoOpen();
    a.onResult(false);
    a.userToggled();
    expect(a.onResult(true)).toBe("keep");
  });

  it("사용자가 닫은 뒤 새 실패가 나면 다시 연다", () => {
    const a = createAutoOpen();
    a.onResult(false);
    a.userToggled();
    expect(a.onResult(false)).toBe("open");
  });

  it("다시 연 뒤 손대지 않고 성공하면 닫는다", () => {
    const a = createAutoOpen();
    a.onResult(false);
    a.userToggled();
    a.onResult(false);
    expect(a.onResult(true)).toBe("close");
  });

  it("성공이 연속되면 두 번째도 유지한다", () => {
    const a = createAutoOpen();
    a.onResult(false);
    expect(a.onResult(true)).toBe("close");
    expect(a.onResult(true)).toBe("keep");
  });
});

describe("CHECK_STEPS", () => {
  it("3개 항목이 있고 ollama serve, ollama pull llama3.2, Chrome을 언급한다", () => {
    expect(CHECK_STEPS).toHaveLength(3);
    const joined = CHECK_STEPS.join("\n");
    expect(joined).toContain("ollama serve");
    expect(joined).toContain("ollama pull llama3.2");
    expect(joined).toContain("Chrome");
  });
});

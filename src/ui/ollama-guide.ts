import type { ConnectionResult } from "../engines";
import { el } from "./dom";

export type Os = "windows" | "mac" | "linux" | "unknown";

export interface NavLike {
  userAgentData?: { platform?: string };
  platform?: string;
  userAgent?: string;
}

function osFromText(t: string | undefined): Os {
  if (!t) return "unknown";
  const s = t.toLowerCase();
  if (s.includes("darwin")) return "mac"; // "darwin"에 "win"이 들어 있어 먼저 거른다.
  if (s.includes("win")) return "windows";
  // iPhone/iPad의 userAgent에는 "like Mac OS X"가 들어 있어 mac보다 먼저 거른다.
  if (/iphone|ipad|ipod|android|cros/.test(s)) return "unknown";
  if (s.includes("mac")) return "mac";
  if (s.includes("linux") || s.includes("x11")) return "linux";
  return "unknown";
}

/** 순서: userAgentData.platform → navigator.platform → userAgent. 판별 실패는 "unknown". */
export function detectOs(nav: NavLike | undefined | null): Os {
  if (!nav) return "unknown";
  for (const t of [nav.userAgentData?.platform, nav.platform, nav.userAgent]) {
    const os = osFromText(typeof t === "string" ? t : undefined);
    if (os !== "unknown") return os;
  }
  return "unknown";
}

/** 연결 실패 중 "허용 주소(OLLAMA_ORIGINS)" 안내는 연결 불가일 때만 보인다. */
export function shouldShowOriginGuide(r: Pick<ConnectionResult, "ok" | "code"> | null | undefined): boolean {
  return !!r && !r.ok && r.code === "unreachable";
}

const ORIGIN_RE = /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/;
export const ORIGIN_PLACEHOLDER = "http://localhost:5173";

/**
 * 명령에 넣을 주소. 와일드카드(*)가 아니라 정확한 origin만 쓴다.
 * 형식이 맞지 않거나 따옴표·공백·셸 특수문자가 있으면 안전하게 예시 주소로 바꾼다.
 */
export function sanitizeOrigin(origin: unknown): string {
  return typeof origin === "string" && origin.length <= 200 && ORIGIN_RE.test(origin) ? origin : ORIGIN_PLACEHOLDER;
}

export interface OsGuide {
  os: Exclude<Os, "unknown">;
  title: string;
  /** 복사할 명령(코드 블록) */
  commands: string[];
  /** 명령 뒤에 할 일 */
  after: string;
}

export function buildOriginGuides(origin: unknown): Record<Exclude<Os, "unknown">, OsGuide> {
  const o = sanitizeOrigin(origin);
  return {
    windows: {
      os: "windows",
      title: "Windows (PowerShell)",
      commands: [`setx OLLAMA_ORIGINS "${o}"`],
      after: "작업 표시줄에서 Ollama를 종료하고 다시 실행하세요. 새 프로세스에만 적용돼요.",
    },
    mac: {
      os: "mac",
      title: "macOS (터미널)",
      commands: [`launchctl setenv OLLAMA_ORIGINS "${o}"`],
      after: "메뉴 막대의 Ollama 앱을 종료하고 다시 실행하세요.",
    },
    linux: {
      os: "linux",
      title: "Linux (systemd)",
      commands: [
        "sudo systemctl edit ollama.service",
        `# 열린 편집기의 [Service] 아래에 추가:\nEnvironment="OLLAMA_ORIGINS=${o}"`,
        "sudo systemctl restart ollama",
      ],
      after: "편집기에서 저장한 뒤 위 재시작 명령을 실행하세요.",
    },
  };
}

export const CHECK_STEPS = [
  "① Ollama가 실행 중인지 확인하세요 (앱을 켜거나 `ollama serve`).",
  "② 대화용 모델이 있는지 확인하세요 (`ollama pull llama3.2`). 설정의 '생성 모델' 이름과 같아야 해요.",
  "③ 브라우저는 Chrome·Edge를 권장해요. '로컬 네트워크' 접근 권한을 물으면 허용하세요.",
] as const;

/** 자동 펼침: 연결 확인이 실패하면 열고, 사용자가 닫은 뒤에도 새 실패가 있으면 다시 연다. */
export function createAutoOpen() {
  let autoOpened = false;
  let userTouched = false;
  return {
    /** 연결 확인 결과가 나올 때마다 호출. "open"이면 펼치고, "close"면 접고, "keep"이면 그대로 둔다. */
    onResult(ok: boolean): "open" | "close" | "keep" {
      if (!ok) {
        autoOpened = true;
        userTouched = false; // 새 실패는 사용자의 이전 조작을 덮는다
        return "open";
      }
      if (autoOpened && !userTouched) {
        autoOpened = false;
        return "close";
      }
      return "keep";
    },
    /** 사용자가 직접 열거나 닫았을 때 */
    userToggled(): void {
      userTouched = true;
    },
  };
}

type Clip = { writeText(t: string): Promise<void> } | undefined;

/** 허용 주소 안내 카드. 글과 코드는 모두 textContent로만 넣는다. */
export function renderOriginGuide(opts: {
  origin: unknown;
  os: Os;
  onRetry: () => void;
  clipboard?: Clip;
}): HTMLElement {
  const guides = buildOriginGuides(opts.origin);
  const clip: Clip =
    opts.clipboard ?? (typeof navigator !== "undefined" ? (navigator.clipboard as Clip) : undefined);

  const block = (g: OsGuide): HTMLElement => {
    const code = g.commands.join("\n");
    const pre = el("pre", { cls: "code" }, [el("code", { text: code })]);
    const note = el("small", { cls: "copy-note", attrs: { role: "status" } });
    const copy = el("button", { text: "복사", cls: "copy", attrs: { type: "button" } });
    copy.addEventListener("click", () => {
      if (!clip) {
        note.textContent = "복사 기능을 쓸 수 없어요. 코드를 직접 선택해 복사하세요.";
        return;
      }
      clip.writeText(code).then(
        () => {
          note.textContent = "복사했어요.";
        },
        () => {
          note.textContent = "복사하지 못했어요. 코드를 직접 선택해 복사하세요.";
        },
      );
    });
    return el("div", { cls: "os-guide" }, [
      el("strong", { text: g.title }),
      pre,
      el("div", { cls: "copy-row" }, [copy, note]),
      el("small", { text: g.after }),
    ]);
  };

  const order: Exclude<Os, "unknown">[] = ["windows", "mac", "linux"];
  const children: Node[] = [
    el("strong", { text: "엔진에 연결하지 못했어요. 이렇게 확인해 보세요." }),
    el("ol", { cls: "steps" }, CHECK_STEPS.map((s) => el("li", { text: s }))),
    el("p", {
      cls: "origin-line",
      text: `허용 주소(OLLAMA_ORIGINS)에 이 페이지의 주소를 넣어야 해요: ${sanitizeOrigin(opts.origin)}`,
    }),
  ];

  if (opts.os === "unknown") {
    for (const k of order) children.push(block(guides[k]));
  } else {
    children.push(block(guides[opts.os]));
    const others = el("details", { cls: "other-os" }, [
      el("summary", { text: "다른 OS 보기" }),
      ...order.filter((k) => k !== opts.os).map((k) => block(guides[k])),
    ]);
    children.push(others);
  }

  const retry = el("button", { text: "다시 확인", attrs: { type: "button" } });
  retry.addEventListener("click", opts.onRetry);
  children.push(retry);
  return el("div", { cls: "origin-guide", attrs: { role: "region", "aria-label": "Ollama 연결 안내" } }, children);
}

import "./style.css";
import { loadChunks, loadVectorstore } from "./data";
import type { ConnectionResult } from "./engines";
import { createChat } from "./ui/chat";
import { storeSafeReason } from "./embedding";
import type { QueryEmbedder, Vectorstore } from "./embedding";
import { el } from "./ui/dom";
import { createModal } from "./ui/modal";
import { createEvalPanel } from "./ui/eval-panel";
import { renderLibrary } from "./ui/library";
import { loadTheme, nextTheme, saveTheme, themeButtonText } from "./ui/theme";
import type { Theme } from "./ui/theme";
import { createSettingsPanel } from "./ui/settings";
import { PRELOAD_DONE, PRELOAD_FAILED, preloadLabel } from "./ui/embed-status";
import { detectOs, renderOriginGuide, shouldShowOriginGuide } from "./ui/ollama-guide";
import type { Chunk } from "./types";

const app = document.getElementById("app");
if (!app) throw new Error("#app not found");

const statusEl = el("span", { cls: "status", text: "엔진: 확인 전", attrs: { role: "status" } });
// 상태 알약을 누르면 엔진 설정 팝업이 열린다.
const statusPill = el("button", { cls: "pill-btn", attrs: { type: "button", title: "엔진 설정" } }, [statusEl]);
statusPill.addEventListener("click", () => engineModal.open());
// 임베딩 미리 받기 진행률(연결 확인 뒤). 끝나면 잠시 보였다가 지운다.
const embedStatus = el("span", { cls: "embed-status", attrs: { role: "status", "aria-live": "polite" } });

// 테마: 이 탭 안(sessionStorage)에서만 유지한다.
let themeStore: Storage | null = null;
try {
  themeStore = sessionStorage;
} catch {
  themeStore = null;
}
let theme: Theme = loadTheme(themeStore);
document.documentElement.dataset.theme = theme;
const banner = el("div", { cls: "banner", attrs: { role: "alert", hidden: "" } });
const retryBtn = el("button", { text: "다시 시도", attrs: { type: "button" } });
const engineBtn = el("button", { text: "엔진 설정", attrs: { type: "button" } });
// 허용 주소(OLLAMA_ORIGINS) 안내는 Ollama가 연결되지 않을 때만 연결 실패 배너에서 연다.
const helpBtn = el("button", { text: "연결 방법 보기", attrs: { type: "button", hidden: "" } });
const bannerText = el("span");
banner.append(bannerText, el("div", { cls: "banner-actions" }, [retryBtn, engineBtn, helpBtn]));
// 벡터 파일이 없거나 틀려 키워드(BM25)로만 찾을 때 눈에 띄게 알린다(안전 모드일 때만 보인다).
const safeBanner = el("div", {
  cls: "safe-banner",
  attrs: { role: "status", hidden: "" },
  text: "안전 모드: 키워드로만 찾는 중이에요. 기분 표현은 잘 못 찾으니 읽고 싶은 주제어를 넣어 보세요.",
});
const scope = el("p", { cls: "scope", text: "자료를 불러오는 중…" });
const loadStatus = el("p", { cls: "scope", attrs: { role: "status" }, text: "자료 0/2 불러오는 중" });
const loadBar = el("progress", { attrs: { max: "2", value: "0", "aria-label": "자료 불러오기 진행률" } });
const libraryHost = el("div");
let loadedCount = 0;
const markLoaded = (what: string, ok: boolean) => {
  loadedCount += 1;
  loadBar.value = loadedCount;
  loadStatus.textContent =
    loadedCount >= 2 ? `자료 불러오기 완료${ok ? "" : ` (${what} 없음: 안전 모드)`}` : `자료 ${loadedCount}/2 불러오는 중`;
  if (loadedCount >= 2) loadBar.setAttribute("hidden", "");
};

function showBanner(text: string | null): void {
  if (!text) {
    banner.setAttribute("hidden", "");
    return;
  }
  bannerText.textContent = text;
  banner.removeAttribute("hidden");
}

// 연결 방법 팝업: Ollama일 때 OS별 허용 주소 명령을 보인다(vLLM 등에는 맞지 않는다).
const helpModal = createModal({ eyebrow: "Connect", title: "엔진 연결하기" });
function renderHelp(): void {
  if (settings.get().kind !== "ollama") {
    helpModal.body.replaceChildren(
      el("p", { cls: "scope", text: "허용 주소(OLLAMA_ORIGINS) 안내는 Ollama에만 쓰여요. 서버가 켜져 있는지, 주소와 접속 키가 맞는지 확인해 주세요." }),
    );
    return;
  }
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  helpModal.body.replaceChildren(
    renderOriginGuide({
      origin: location.origin,
      os: detectOs(nav),
      onRetry: () => {
        helpModal.close();
        checkBtn()?.click();
      },
    }),
  );
}
const openHelp = () => {
  renderHelp();
  helpModal.open();
};
function updateGuide(r: ConnectionResult | null): void {
  if (settings.get().kind === "ollama" && shouldShowOriginGuide(r)) helpBtn.removeAttribute("hidden");
  else helpBtn.setAttribute("hidden", "");
}

const settings = createSettingsPanel((r: ConnectionResult | null) => {
  updateGuide(r);
  if (r?.ok) {
    statusEl.textContent = "엔진: 연결됨";
    statusEl.className = "status ok";
    showBanner(null);
    engineReady = true;
    preloadEmbedder();
  } else {
    statusEl.textContent = "엔진: 연결 안 됨";
    statusEl.className = "status bad";
    showBanner(r?.message ?? "연결 확인 중 오류가 났어요.");
  }
}, () => chat.refresh());
// 임베딩 모듈은 크므로 첫 질문 때 불러온다(지연 로딩).
let realEmbedder: QueryEmbedder | null = null;
const lazyEmbedder: QueryEmbedder = {
  async embedQuery(q, onProgress) {
    if (!realEmbedder) {
      const { BrowserEmbedder } = await import("./embedding/browser");
      realEmbedder = new BrowserEmbedder();
    }
    return realEmbedder.embedQuery(q, onProgress);
  },
  async preload(onProgress) {
    if (!realEmbedder) {
      const { BrowserEmbedder } = await import("./embedding/browser");
      realEmbedder = new BrowserEmbedder();
    }
    await realEmbedder.preload?.(onProgress);
  },
};
// 연결 확인이 되면 첫 질문을 기다리지 않고 임베딩 모델을 뒤에서 받아 둔다.
// 벡터가 없거나 맞지 않아 안전 모드(BM25)로 도는 경우는 받지 않는다. 한 번 받으면 다시 하지 않는다.
let engineReady = false;
let preloadState: "idle" | "running" | "done" = "idle";
function preloadEmbedder(): void {
  if (preloadState !== "idle" || !currentStore || storeSafeReason(currentStore)) return;
  preloadState = "running";
  lazyEmbedder
    .preload?.((p) => {
      embedStatus.textContent = preloadLabel(p);
    })
    .then(
      () => {
        preloadState = "done";
        embedStatus.textContent = PRELOAD_DONE;
        setTimeout(() => {
          embedStatus.textContent = "";
        }, 3000);
      },
      () => {
        preloadState = "idle";
        embedStatus.textContent = PRELOAD_FAILED;
      },
    );
}
// 평가 패널(F-10)이 채팅과 같은 자료·벡터를 쓰도록 현재 값을 공유한다.
let currentChunks: Chunk[] = [];
let currentStore: Vectorstore | null = null;
const chat = createChat(settings, (msg) => {
  statusEl.textContent = "엔진: 오류";
  statusEl.className = "status bad";
  showBanner(msg);
}, lazyEmbedder);
settings.onChange(() => {
  statusEl.textContent = "엔진: 확인 전";
  statusEl.className = "status";
  chat.refresh();
});

const checkBtn = (): HTMLButtonElement | null => settings.root.querySelector<HTMLButtonElement>("#check-btn");
retryBtn.addEventListener("click", () => checkBtn()?.click());
engineBtn.addEventListener("click", () => engineModal.open());
helpBtn.addEventListener("click", openHelp);

// 엔진 설정 팝업: 설정 입력칸, 연결 확인, 개발자용 평가 실행.
const engineModal = createModal({ eyebrow: "Engine", title: "엔진 설정" });
const helpLink = el("button", { cls: "btn-link", text: "연결이 안 되나요?", attrs: { type: "button" } });
helpLink.addEventListener("click", openHelp);
const evalPanel = createEvalPanel({
  settings,
  embedder: lazyEmbedder,
  getChunks: () => currentChunks,
  getStore: () => currentStore,
});
engineModal.body.append(
  settings.root,
  el("div", { cls: "row" }, [helpLink]),
  el("details", { cls: "dev-eval" }, [el("summary", { text: "개발자용 · 평가 실행" }), evalPanel.root]),
);

// 서재 안내 팝업: 소개·자료 범위·목록(전체/책/논문)·범위 밖 안내.
const libraryModal = createModal({ eyebrow: "About", title: "이 서재는 이렇게 써요" });
libraryModal.body.append(
  el("p", {
    cls: "intro",
    text: "기분이나 상황을 말하면, 서재에 있는 책과 논문의 요약 자료에서 근거와 함께 추천해 드려요.",
  }),
  scope,
  libraryHost,
  el("p", {
    cls: "outside box",
    text: "범위 밖: 서재에 없는 책, 서점 재고·가격, 날씨, 로그인·비밀번호 같은 질문에는 추천하지 않고 범위를 안내해요.",
  }),
);

// 헤더 버튼
const iconBtn = (text: string, title: string, onClick: () => void): HTMLButtonElement => {
  const b = el("button", { cls: "icon-btn", text, attrs: { type: "button", title, "aria-label": title } });
  b.addEventListener("click", onClick);
  return b;
};
const openAbout = () => libraryModal.open();
const themeBtn = iconBtn(themeButtonText(theme), "밝게/어둡게", () => {
  theme = nextTheme(theme);
  document.documentElement.dataset.theme = theme;
  themeBtn.textContent = themeButtonText(theme);
  saveTheme(themeStore, theme);
});
// 새 대화: 화면의 대화 기록만 비운다(답변 중에는 누르지 않은 것으로 본다).
const resetBtn = iconBtn("↺", "새 대화", () => {
  if (chat.root.querySelector("#cancel-btn:not([hidden])")) return;
  chat.root.querySelector(".log")?.replaceChildren();
});

// 예시 칩: 질문칸에 문구만 채운다(보내기는 사용자가 누른다).
const questionBox = (): HTMLTextAreaElement | null => chat.root.querySelector<HTMLTextAreaElement>("#question");
const exampleChip = (label: string, question: string): HTMLButtonElement => {
  const b = el("button", { cls: "chip", text: label, attrs: { type: "button" } });
  b.addEventListener("click", () => {
    const q = questionBox();
    if (!q || q.disabled) return;
    q.value = question;
    q.dispatchEvent(new Event("input", { bubbles: true }));
    q.focus();
  });
  return b;
};
const booksNum = el("b", { text: "-" });
const papersNum = el("b", { text: "-" });
const aboutLink = el("button", { cls: "link-btn", text: "서재 목록 보기 →", attrs: { type: "button" } });
aboutLink.addEventListener("click", openAbout);
const heroTop = el("div", { cls: "hero-top" }, [
  el("div", { cls: "eyebrow", text: "Book · Paper · Library" }),
  el("h1", {}, [document.createTextNode("오늘 마음에 맞는"), el("br"), el("em", { text: "책과 논문" }), document.createTextNode("을 골라 드려요")]),
  el("p", { text: "기분이나 상황을 말해 주면, 서재의 요약 자료에서 근거와 함께 추천해요." }),
]);
const heroTail = el("div", { cls: "hero-tail" }, [
  el("div", { cls: "chips" }, [
    exampleChip("마음이 지쳤어요", "마음이 지쳤는데 무엇을 읽을까?"),
    exampleChip("AI의 앞날이 궁금해요", "AI가 어디까지 갈지 궁금해"),
    exampleChip("세상이 크게 느껴져요", "세상이 너무 크게 느껴져요"),
    exampleChip("오늘 날씨는?", "오늘 날씨 어때?"),
  ]),
  el("div", { cls: "shelf-row" }, [
    el("div", { cls: "eyebrow dim", text: "01 · 서재" }),
    el("div", { cls: "shelf-grid" }, [
      el("div", { cls: "stat" }, [booksNum, el("span", { text: "책 · 철학·소설·물리·AI" })]),
      el("div", { cls: "stat" }, [papersNum, el("span", { text: "논문 · LLM·검색·추론" })]),
      el("div", { cls: "stat" }, [el("span", { text: "책과 논문을 함께 찾아요." }), el("br"), aboutLink]),
    ]),
    loadBar,
    loadStatus,
  ]),
]);
const hero = el("section", { cls: "hero" }, [heroTop, chat.root, heroTail]);
// 대화가 시작되면 첫 화면 문구와 칩·서재 카드는 접어 둔다(대화 화면 배치는 다음 단계).
const logEl = chat.root.querySelector(".log");
if (logEl) {
  new MutationObserver(() => hero.classList.toggle("chatting", logEl.childElementCount > 0)).observe(logEl, {
    childList: true,
  });
}

app.append(
  el("header", { cls: "top" }, [
    el("div", { cls: "top-in" }, [
      el("div", { cls: "logo" }, [el("i", { text: "b", attrs: { "aria-hidden": "true" } }), document.createTextNode("책논서재")]),
      el("div", { cls: "sp" }),
      embedStatus,
      statusPill,
      iconBtn("i", "서재 안내", openAbout),
      themeBtn,
      resetBtn,
    ]),
  ]),
  el("main", { cls: "page" }, [
  safeBanner,
  banner,
  hero,
  ]),
);

void loadChunks().then(({ chunks, source }) => {
  currentChunks = chunks;
  chat.setChunks(chunks);
  libraryHost.replaceChildren(renderLibrary(chunks));
  markLoaded("청크", chunks.length > 0);
  const books = chunks.filter((c) => c.kind === "book").length;
  const papers = chunks.filter((c) => c.kind === "paper").length;
  booksNum.textContent = String(books);
  papersNum.textContent = String(papers);
  scope.textContent =
    source === "chunks.sample.json"
      ? `자료 범위: 샘플 자료 ${chunks.length}개 (책 ${books}권, 논문 ${papers}편). 실제 서재 자료는 준비 중이에요.`
      : `자료 범위: 책 ${books}권, 논문 ${papers}편의 요약 자료.`;
});

// 벡터 파일이 없거나 틀리면 null → 안전 모드. 
void loadVectorstore().then((v) => {
  currentStore = v;
  chat.setStore(v);
  // 벡터보다 연결 확인이 먼저 끝났으면 여기서 미리 받기를 시작한다.
  if (engineReady) preloadEmbedder();
  markLoaded("벡터", v !== null);
  // 파일이 없거나 모델·접두어가 앱과 다르면 채팅도 안전 모드로 돈다(같은 판정을 쓴다).
  if (storeSafeReason(v)) safeBanner.removeAttribute("hidden");
});

// 첫 화면에서 기본 설정으로 연결 상태를 한 번 확인한다.
checkBtn()?.click();

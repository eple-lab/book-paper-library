import { el } from "./dom";
import { isBackdropClick, isCloseKey, isTabCandidate, nextFocusIndex, pickOpener } from "./modal-logic";

export interface Modal {
  root: HTMLElement;
  /** 안쪽 내용을 넣는 곳 */
  body: HTMLElement;
  open(): void;
  close(switching?: boolean): void;
  isOpen(): boolean;
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

/** 포커스 후보 요소들. 닫힌 details 안의 요소(summary 제외)와 그려지지 않는 요소는 뺀다. */
function candidates(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => {
    const closed = n.closest("details:not([open])");
    return isTabCandidate({
      rendered: n.getClientRects().length > 0,
      inClosedDetails: closed !== null,
      isOwnSummary: closed !== null && n.tagName === "SUMMARY" && n.parentElement === closed,
    });
  });
}

let seq = 0;
let backdrop: HTMLElement | null = null;
let current: Modal | null = null;
let opener: HTMLElement | null = null;
let savedOverflow = "";
let locked = false;
const modals = new Set<{ modal: Modal; dialog: HTMLElement }>();

function ensureBackdrop(): HTMLElement {
  if (backdrop) return backdrop;
  backdrop = el("div", { cls: "backdrop", attrs: { hidden: "" } });
  backdrop.addEventListener("click", (e) => {
    if (isBackdropClick(e.target, backdrop)) current?.close();
  });
  document.body.appendChild(backdrop);
  document.addEventListener("keydown", (e) => {
    if (!current) return;
    if (isCloseKey(e.key)) {
      e.preventDefault();
      current.close();
      return;
    }
    if (e.key !== "Tab") return;
    const dialog = [...modals].find((m) => m.modal === current)?.dialog;
    if (!dialog) return;
    const items = candidates(dialog);
    const idx = items.indexOf(document.activeElement as HTMLElement);
    const next = nextFocusIndex(items.length, idx, e.shiftKey);
    e.preventDefault();
    if (next === null) dialog.focus();
    else items[next].focus();
  });
  return backdrop;
}

/**
 * 공용 팝업. role="dialog", aria-modal, aria-labelledby. 열릴 때 안쪽 첫 요소로 포커스,
 * ✕·바깥 클릭·Esc로 닫히고 닫힌 뒤 처음 연 버튼으로 포커스가 돌아온다. 열린 동안 Tab은 팝업 안에서만 돈다.
 * 한 번에 하나만 열린다(다른 팝업을 열면 지금 것은 닫히고, 돌아갈 곳은 처음 연 버튼).
 */
export function createModal(opts: { eyebrow: string; title: string; closeLabel?: string }): Modal {
  const id = `modal-${++seq}`;
  const titleEl = el("h2", { text: opts.title, attrs: { id: `${id}-title` } });
  const closeBtn = el("button", {
    cls: "icon-btn x",
    text: "✕",
    attrs: { type: "button", "aria-label": opts.closeLabel ?? "닫기" },
  });
  const body = el("div", { cls: "modal-body" });
  const dialog = el(
    "div",
    {
      cls: "modal",
      attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": `${id}-title`, tabindex: "-1", hidden: "" },
    },
    // 머리(✕·eyebrow·제목)는 고정하고 몸통만 스크롤한다.
    [el("div", { cls: "modal-head" }, [closeBtn, el("div", { cls: "eyebrow", text: opts.eyebrow }), titleEl]), body],
  );

  const modal: Modal = {
    root: dialog,
    body,
    isOpen: () => !dialog.hasAttribute("hidden"),
    open() {
      const bd = ensureBackdrop();
      if (current && current !== modal) current.close(true);
      if (!current) opener = pickOpener(opener, document.activeElement as HTMLElement | null);
      // 배경 스크롤 잠금은 처음 열 때 한 번만 건다(팝업에서 팝업으로 넘어가도 원래 값을 잃지 않는다).
      if (!locked) {
        savedOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        locked = true;
      }
      current = modal;
      bd.removeAttribute("hidden");
      dialog.removeAttribute("hidden");
      // 안쪽 첫 요소(✕ 다음의 입력·버튼)로 포커스. 없으면 ✕, 그것도 없으면 팝업 자체.
      const first = candidates(dialog).find((n) => n !== closeBtn);
      (first ?? closeBtn).focus();
    },
    close(switching = false) {
      dialog.setAttribute("hidden", "");
      if (current !== modal) return;
      current = null;
      if (switching) return; // 곧 다른 팝업이 열린다. 돌아갈 곳은 그대로 둔다.
      backdrop?.setAttribute("hidden", "");
      document.body.style.overflow = savedOverflow;
      locked = false;
      const back = opener;
      opener = null;
      if (back && document.contains(back)) back.focus();
    },
  } as Modal;
  closeBtn.addEventListener("click", () => modal.close());
  modals.add({ modal, dialog });
  document.body.appendChild(dialog);
  return modal;
}

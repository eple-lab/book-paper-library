import type { Chunk } from "../types";
import { chunkLabel } from "./chunk-label";
import { el, safeHref } from "./dom";

export type LibraryTab = "all" | "book" | "paper";

/** 탭에 맞는 자료만 고른다(순서는 그대로). */
export function filterByKind(chunks: Chunk[], tab: LibraryTab): Chunk[] {
  return tab === "all" ? chunks : chunks.filter((c) => c.kind === tab);
}

function itemFor(c: Chunk): HTMLElement {
  const href = safeHref(c.url);
  const link = href
    ? el("a", { text: "출처", attrs: { href, target: "_blank", rel: "noopener noreferrer" } })
    : el("span", { text: "(링크 없음)" });
  return el("li", {}, [
    el("span", { cls: "kind", text: c.kind === "book" ? "책" : "논문" }),
    el("span", { text: ` ${c.id} ${chunkLabel(c)} · ${c.section} ` }),
    link,
  ]);
}

/** 서재 자료 목록: 전체/책/논문 탭, 종류, 제목, 주제, 출처 링크. 글은 textContent로만 넣는다. */
export function renderLibrary(chunks: Chunk[]): HTMLElement {
  const books = chunks.filter((c) => c.kind === "book").length;
  const papers = chunks.filter((c) => c.kind === "paper").length;
  const list = el("ul", { cls: "library-list" });
  const tabs: [LibraryTab, string][] = [
    ["all", `전체 ${chunks.length}`],
    ["book", `책 ${books}`],
    ["paper", `논문 ${papers}`],
  ];
  const buttons = tabs.map(([tab, text]) => {
    const b = el("button", { cls: "tab", text, attrs: { type: "button", "aria-pressed": "false" } });
    b.addEventListener("click", () => show(tab));
    return b;
  });
  const show = (tab: LibraryTab) => {
    tabs.forEach(([t], i) => {
      buttons[i].setAttribute("aria-pressed", String(t === tab));
      buttons[i].classList.toggle("on", t === tab);
    });
    list.replaceChildren(...filterByKind(chunks, tab).map(itemFor));
  };
  show("all");
  return el("div", { cls: "library" }, [el("div", { cls: "tabs" }, buttons), list]);
}

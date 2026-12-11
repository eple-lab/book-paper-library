import type { Chunk } from "../types";
import { chunkLabel } from "./chunk-label";
import { el, safeHref } from "./dom";

export type LibraryTab = "all" | "book" | "paper";

/** 탭에 맞는 자료만 고른다(순서는 그대로). */
export function filterByKind(chunks: Chunk[], tab: LibraryTab): Chunk[] {
  return tab === "all" ? chunks : chunks.filter((c) => c.kind === tab);
}

export interface LibraryItemModel {
  /** 알약 태그의 클래스(shelf-tag book | shelf-tag paper) */
  tagCls: string;
  tagText: string;
  title: string;
  /** 작은 글씨 줄: 주제 · id */
  meta: string;
  /** 안전한 http(s) 주소. 없으면 null */
  href: string | null;
}

/** 목록 한 줄에 보일 값. 화면(DOM)과 따로 두어 시험하기 쉽게 한다. */
export function libraryItemModel(c: Chunk): LibraryItemModel {
  const isBook = c.kind === "book";
  return {
    tagCls: `shelf-tag ${isBook ? "book" : "paper"}`,
    tagText: isBook ? "책" : "논문",
    title: chunkLabel(c),
    meta: `${c.section} · ${c.id}`,
    href: safeHref(c.url),
  };
}

function itemFor(c: Chunk): HTMLElement {
  const m = libraryItemModel(c);
  const link = m.href
    ? el("a", { text: "출처", attrs: { href: m.href, target: "_blank", rel: "noopener noreferrer" } })
    : el("span", { text: "(링크 없음)" });
  return el("li", {}, [
    el("span", { cls: m.tagCls, text: m.tagText }),
    el("div", { cls: "shelf-body" }, [
      el("span", { cls: "shelf-title", text: m.title }),
      el("small", {}, [el("span", { text: `${m.meta} · ` }), link]),
    ]),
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

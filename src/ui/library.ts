import type { Chunk } from "../types";
import { chunkLabel } from "./chunk-label";
import { el, safeHref } from "./dom";

/** 서재 자료 목록: 종류, 제목, 주제, 출처 링크. 글은 textContent로만 넣는다. */
export function renderLibrary(chunks: Chunk[]): HTMLElement {
  const books = chunks.filter((c) => c.kind === "book").length;
  const papers = chunks.filter((c) => c.kind === "paper").length;
  const list = el("ul", { cls: "library-list" });
  for (const c of chunks) {
    const href = safeHref(c.url);
    const link = href
      ? el("a", { text: "출처", attrs: { href, target: "_blank", rel: "noopener noreferrer" } })
      : el("span", { text: "(링크 없음)" });
    list.appendChild(
      el("li", {}, [
        el("span", { cls: "kind", text: c.kind === "book" ? "책" : "논문" }),
        el("span", { text: ` ${c.id} ${chunkLabel(c)} · ${c.section} ` }),
        link,
      ]),
    );
  }
  return el("details", { cls: "library" }, [
    el("summary", { text: `서재 자료 보기 (책 ${books}권, 논문 ${papers}편)` }),
    list,
  ]);
}

import type { Chunk, SearchHit } from "../types";
import { chunkLabel } from "./chunk-label";
import { el, safeHref } from "./dom";

/** 출처 칩 목록. 칩(ID)을 누르면 section·검색 방식·점수·원문 링크가 펼쳐진다. */
export function renderSources(hits: SearchHit[], chunks: Chunk[]): HTMLElement {
  const byId = new Map(chunks.map((c) => [c.id, c]));
  const wrap = el("div", { cls: "sources" });
  const detail = el("div", { cls: "source-detail", attrs: { hidden: "" } });
  let openId: string | null = null;

  const chips: HTMLButtonElement[] = [];
  for (const h of hits) {
    const chunk = byId.get(h.id);
    const chip = el("button", {
      cls: "chip",
      text: h.id,
      attrs: { type: "button", "aria-expanded": "false", title: chunk ? chunkLabel(chunk) : h.id },
    });
    chip.addEventListener("click", () => {
      if (openId === h.id) {
        openId = null;
        detail.setAttribute("hidden", "");
        chips.forEach((c) => c.setAttribute("aria-expanded", "false"));
        return;
      }
      openId = h.id;
      chips.forEach((c) => c.setAttribute("aria-expanded", String(c === chip)));
      detail.replaceChildren(...detailRows(h, chunk));
      detail.removeAttribute("hidden");
    });
    chips.push(chip);
    wrap.appendChild(chip);
  }
  wrap.appendChild(detail);
  return wrap;
}

function detailRows(h: SearchHit, chunk: Chunk | undefined): Node[] {
  const href = chunk ? safeHref(chunk.url) : null;
  const link = href
    ? el("a", { text: href, attrs: { href, target: "_blank", rel: "noopener noreferrer" } })
    : el("span", { text: "(원문 링크 없음)" });
  return [
    el("strong", { text: `${h.id} · ${chunk ? chunkLabel(chunk) : ""}` }),
    el("div", { text: `section: ${h.section}` }),
    el("div", { text: `검색 방식: ${h.method}` }),
    el("div", { text: `점수: ${h.score.toFixed(3)}` }),
    el("div", {}, [el("span", { text: "원문: " }), link]),
  ];
}

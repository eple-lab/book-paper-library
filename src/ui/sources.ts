import type { Chunk, SearchHit } from "../types";
import { chunkLabel } from "./chunk-label";
import { partitionSources } from "./citations";
import { el, safeHref } from "./dom";

/**
 * 출처 칩 목록. 칩(ID)을 누르면 section·검색 방식·점수·원문 링크가 펼쳐진다.
 * answer가 주어지면 답변이 인용한 [BP-xxx] 자료를 먼저 보이고, 나머지는 "검색됐지만 쓰지 않은 자료"로 따로 묶는다.
 */
export function renderSources(hits: SearchHit[], chunks: Chunk[], answer?: string): HTMLElement {
  const byId = new Map(chunks.map((c) => [c.id, c]));
  const wrap = el("div", { cls: "sources" });
  const detail = el("div", { cls: "source-detail", attrs: { hidden: "" } });
  let openId: string | null = null;

  const chips: HTMLButtonElement[] = [];
  const makeChip = (h: SearchHit): HTMLButtonElement => {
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
    return chip;
  };

  if (answer === undefined) {
    for (const h of hits) wrap.appendChild(makeChip(h));
  } else {
    const { cited, unused } = partitionSources(answer, hits);
    for (const h of cited) wrap.appendChild(makeChip(h));
    if (unused.length > 0) {
      const group = el("div", { cls: "sources-unused" }, [
        el("span", { cls: "sources-label", text: "검색됐지만 쓰지 않은 자료" }),
        ...unused.map(makeChip),
      ]);
      wrap.appendChild(group);
    }
  }
  wrap.appendChild(detail);
  return wrap;
}

/** 검색 방식 표기. 아는 값은 그대로, 모르는 값은 문자열로 바꿔 보여 준다(깨지지 않는다). */
export function methodLabel(method: unknown): string {
  if (method === "vector" || method === "bm25") return method;
  if (method === "title") return "제목 색인";
  if (method === "pick") return "서재지기 추천";
  return typeof method === "string" && method.length > 0 ? method.slice(0, 30) : "알 수 없음";
}

function detailRows(h: SearchHit, chunk: Chunk | undefined): Node[] {
  const href = chunk ? safeHref(chunk.url) : null;
  const link = href
    ? el("a", { text: href, attrs: { href, target: "_blank", rel: "noopener noreferrer" } })
    : el("span", { text: "(원문 링크 없음)" });
  return [
    el("strong", { text: `${h.id} · ${chunk ? chunkLabel(chunk) : ""}` }),
    el("div", { text: `section: ${h.section}` }),
    el("div", { text: `검색 방식: ${methodLabel(h.method)}` }),
    // 사람이 고른 추천(pick)은 검색 점수가 없다.
    ...(h.method === "pick" ? [] : [el("div", { text: `점수: ${h.score.toFixed(3)}` })]),
    el("div", {}, [el("span", { text: "원문: " }), link]),
  ];
}

/**
 * 사람이 고른 추천 책 칩(FEAT-14 "서재지기 추천"). 검색 결과가 아니라 고정 목록이라 점수가 없다.
 * chunks에 없는 id는 건너뛴다. 하나도 없으면 null.
 */
export function renderPickedSources(ids: readonly string[], chunks: Chunk[]): HTMLElement | null {
  const known = new Set(chunks.map((c) => c.id));
  const hits: SearchHit[] = [];
  for (const id of ids) {
    const chunk = chunks.find((c) => c.id === id);
    if (known.has(id) && chunk) hits.push({ id, section: chunk.section, score: 0, method: "pick" });
  }
  return hits.length > 0 ? renderSources(hits, chunks) : null;
}

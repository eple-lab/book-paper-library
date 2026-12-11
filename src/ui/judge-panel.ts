import type { FeedbackStore, Rating } from "../feedback/store";
import { GROUNDED_LABEL, JudgeError } from "../judge/judge";
import type { JudgeResult } from "../judge/judge";
import { el } from "./dom";

const reduceMotion = (): boolean => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** 판정 실패 때 배지에 보이는 글자(영문 식별자 judgeError는 화면에 쓰지 않는다). */
export const JUDGE_FAILED_BADGE = "판정 실패";

/** "자세히" 접힘 상태 → 버튼 글자와 aria-expanded 값. */
export function moreView(open: boolean): { label: string; expanded: "true" | "false" } {
  return { label: open ? "자세히 ▴" : "자세히 ▾", expanded: open ? "true" : "false" };
}

/** 판정이 실패하면 오류 이유가 바로 보이도록 펼친다. 성공이면 기본 접힘. */
export function shouldOpenMore(judgeFailed: boolean): boolean {
  return judgeFailed;
}

export function judgeSummary(r: { rating: Rating | null; judge: JudgeResult | null; judgeError: string | null }): string {
  const mine = r.rating === "up" ? "좋아요" : r.rating === "down" ? "별로예요" : "평가 없음";
  const judge = r.judge
    ? `${GROUNDED_LABEL[r.judge.grounded]} · 거절 판정 ${r.judge.refusalCorrect ? "적절" : "부적절"}`
    : r.judgeError
      ? `판정 실패 (${r.judgeError})`
      : "판정 중";
  return `내 평가: ${mine} / 판정: ${judge}`;
}

/**
 * 답변 아래 판정 배지와 피드백 버튼. 판정은 답변 표시를 막지 않고, 실패해도 답변·출처는 그대로 둔다.
 * 모든 글은 textContent로만 넣는다.
 */
export function createJudgePanel(opts: {
  answerId: string;
  store: FeedbackStore;
  runJudge: () => Promise<JudgeResult>;
}): HTMLElement {
  const { answerId, store } = opts;
  const badge = el("span", { cls: "badge", text: "판정 중…" });
  // 추가 배지: 꼬리표·내용 불일치 / 판정 불확실. 글은 textContent로만 넣는다.
  const mismatchBadge = el("span", { cls: "badge warn", text: "꼬리표와 내용 불일치", attrs: { hidden: "" } });
  const inconsistentBadge = el("span", { cls: "badge warn", text: "판정 불확실", attrs: { hidden: "" } });
  const reason = el("small", { cls: "reason" });
  const summary = el("div", { cls: "tag summary" });
  // 판정 이유와 요약은 "자세히"로 접는다(기본 접힘).
  const moreId = `judge-more-${answerId}`;
  const more = el("div", { cls: "more", attrs: { id: moreId, hidden: "" } }, [reason, summary]);
  const moreBtn = el("button", {
    cls: "more-btn",
    text: "자세히 ▾",
    attrs: { type: "button", "aria-expanded": "false", "aria-controls": moreId },
  });
  const setMore = (open: boolean) => {
    const v = moreView(open);
    moreBtn.setAttribute("aria-expanded", v.expanded);
    moreBtn.textContent = v.label;
    if (open) more.removeAttribute("hidden");
    else more.setAttribute("hidden", "");
  };
  moreBtn.addEventListener("click", () => {
    const open = moreBtn.getAttribute("aria-expanded") !== "true";
    setMore(open);
    // 펼친 패널이 화면 밖(입력창 아래)에 있으면 보이는 곳까지 옮긴다. jsdom에는 scrollIntoView가 없다.
    if (open) more.scrollIntoView?.({ block: "nearest", behavior: reduceMotion() ? "auto" : "smooth" });
  });
  const up = el("button", { text: "좋아요", cls: "fb", attrs: { type: "button", "aria-pressed": "false" } });
  const down = el("button", { text: "별로예요", cls: "fb", attrs: { type: "button", "aria-pressed": "false" } });

  const refresh = () => {
    const rec = store.get(answerId) ?? { rating: null, judge: null, judgeError: null };
    up.setAttribute("aria-pressed", String(rec.rating === "up"));
    down.setAttribute("aria-pressed", String(rec.rating === "down"));
    summary.textContent = judgeSummary(rec);
  };

  const rate = (r: Rating) => () => {
    store.setRating(answerId, r);
    refresh();
  };
  up.addEventListener("click", rate("up"));
  down.addEventListener("click", rate("down"));

  const root = el("div", { cls: "judge" }, [
    el("div", { cls: "judge-row" }, [badge, mismatchBadge, inconsistentBadge, up, down, moreBtn]),
    more,
  ]);
  refresh();

  opts
    .runJudge()
    .then((j) => {
      store.setJudge(answerId, j);
      badge.textContent = `${GROUNDED_LABEL[j.grounded]} · 거절 판정 ${j.refusalCorrect ? "적절" : "부적절"}`;
      badge.className = `badge ${j.grounded}`;
      // 추가 배지: labelMismatch → '꼬리표와 내용 불일치', inconsistent → '판정 불확실'
      if (j.labelMismatch) mismatchBadge.removeAttribute("hidden");
      else mismatchBadge.setAttribute("hidden", "");
      if (j.inconsistent) inconsistentBadge.removeAttribute("hidden");
      else inconsistentBadge.setAttribute("hidden", "");
      reason.textContent = j.reason;
      refresh();
    })
    .catch((e: unknown) => {
      const msg = e instanceof JudgeError ? e.message : "판정 중 오류가 났어요.";
      store.setJudgeError(answerId, msg);
      badge.textContent = JUDGE_FAILED_BADGE;
      badge.className = "badge bad";
      mismatchBadge.setAttribute("hidden", "");
      inconsistentBadge.setAttribute("hidden", "");
      reason.textContent = msg;
      setMore(shouldOpenMore(true));
      refresh();
    });

  return root;
}

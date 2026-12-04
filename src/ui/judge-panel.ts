import type { FeedbackStore, Rating } from "../feedback/store";
import { GROUNDED_LABEL, JudgeError } from "../judge/judge";
import type { JudgeResult } from "../judge/judge";
import { el } from "./dom";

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
  moreBtn.addEventListener("click", () => {
    const open = moreBtn.getAttribute("aria-expanded") !== "true";
    moreBtn.setAttribute("aria-expanded", String(open));
    moreBtn.textContent = open ? "자세히 ▴" : "자세히 ▾";
    if (open) more.removeAttribute("hidden");
    else more.setAttribute("hidden", "");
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
      badge.textContent = "judgeError";
      badge.className = "badge bad";
      mismatchBadge.setAttribute("hidden", "");
      inconsistentBadge.setAttribute("hidden", "");
      reason.textContent = msg;
      refresh();
    });

  return root;
}

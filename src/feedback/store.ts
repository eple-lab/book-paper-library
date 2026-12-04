import type { Grounded, JudgeResult } from "../judge/judge";

export type Rating = "up" | "down";

export interface FeedbackRecord {
  answerId: string;
  rating: Rating | null;
  judge: JudgeResult | null;
  /** 판정 실패 시 화면에 보여 준 문구 */
  judgeError: string | null;
}

const KEY = "bpl.feedback.v1";
const MAX_RECORDS = 200;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const GROUNDED_VALUES: readonly Grounded[] = ["yes", "partial", "no", "n/a"];

/**
 * 저장된 judge 값은 형식 검사 후에만 쓴다.
 * 옛 형식 판정 기록(labelMismatch·inconsistent 필드가 없거나 형식이 맞지 않는 judge 값)은 버리고 null로 둔다.
 */
function sanitizeJudge(v: unknown): JudgeResult | null {
  if (!v || typeof v !== "object") return null;
  const j = v as Record<string, unknown>;
  if (!GROUNDED_VALUES.includes(j.grounded as Grounded)) return null;
  if (typeof j.refusalCorrect !== "boolean") return null;
  if (typeof j.reason !== "string") return null;
  if (typeof j.labelMismatch !== "boolean") return null;
  if (typeof j.inconsistent !== "boolean") return null;
  return {
    grounded: j.grounded as Grounded,
    refusalCorrect: j.refusalCorrect,
    reason: j.reason,
    labelMismatch: j.labelMismatch,
    inconsistent: j.inconsistent,
  };
}

/**
 * 답변별 피드백 저장소. 메모리가 기준이고 sessionStorage가 되면 같이 저장한다.
 * 질문·답변 본문은 저장하지 않는다 (id, 평가, 판정 요약만).
 */
export function createFeedbackStore(storage?: StorageLike | null) {
  const records = new Map<string, FeedbackRecord>();

  const persist = () => {
    try {
      storage?.setItem(KEY, JSON.stringify([...records.values()].slice(-MAX_RECORDS)));
    } catch {
      /* 저장 불가여도 메모리로 동작 */
    }
  };

  try {
    const raw = storage?.getItem(KEY);
    if (raw) {
      const arr = JSON.parse(raw) as unknown;
      if (Array.isArray(arr)) {
        for (const r of arr) {
          if (r && typeof r.answerId === "string" && (r.rating === "up" || r.rating === "down" || r.rating === null)) {
            records.set(r.answerId, {
              answerId: r.answerId,
              rating: r.rating,
              // 옛 형식이거나 형식이 맞지 않는 판정 기록은 버리되 rating은 남긴다.
              judge: sanitizeJudge(r.judge),
              judgeError: typeof r.judgeError === "string" ? r.judgeError : null,
            });
          }
        }
      }
    }
  } catch {
    /* 깨진 저장값은 무시 */
  }

  const ensure = (id: string): FeedbackRecord => {
    let r = records.get(id);
    if (!r) {
      r = { answerId: id, rating: null, judge: null, judgeError: null };
      records.set(id, r);
    }
    return r;
  };

  return {
    /** 같은 평가를 다시 누르면 취소(null)한다. */
    setRating(id: string, rating: Rating): FeedbackRecord {
      const r = ensure(id);
      r.rating = r.rating === rating ? null : rating;
      persist();
      return { ...r };
    },
    setJudge(id: string, judge: JudgeResult): FeedbackRecord {
      const r = ensure(id);
      // 저장 전에도 형식 검사. 형식이 맞지 않으면 judge를 버린다.
      r.judge = sanitizeJudge(judge);
      r.judgeError = null;
      persist();
      return { ...r };
    },
    setJudgeError(id: string, message: string): FeedbackRecord {
      const r = ensure(id);
      r.judge = null;
      r.judgeError = message.slice(0, 200);
      persist();
      return { ...r };
    },
    get(id: string): FeedbackRecord | undefined {
      const r = records.get(id);
      return r ? { ...r } : undefined;
    },
    all(): FeedbackRecord[] {
      return [...records.values()].map((r) => ({ ...r }));
    },
  };
}

export type FeedbackStore = ReturnType<typeof createFeedbackStore>;

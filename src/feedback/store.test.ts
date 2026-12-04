import { describe, expect, it } from "vitest";
import { createFeedbackStore } from "./store";
import type { JudgeResult } from "../judge/judge";

const KEY = "bpl.feedback.v1";

/** Map으로 만든 가짜 sessionStorage */
function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

const judge: JudgeResult = { grounded: "yes", refusalCorrect: true, labelMismatch: false, inconsistent: false, reason: "근거 있음" };

/** 새 형식 판정 기록. labelMismatch·inconsistent가 없는 옛 형식과 구분한다. */
const oldFormatJudge = { grounded: "yes", refusalCorrect: true, reason: "옛 판정" };

describe("createFeedbackStore (저장소 없이)", () => {
  it("up을 누르면 rating이 up", () => {
    const s = createFeedbackStore();
    expect(s.setRating("a1", "up").rating).toBe("up");
  });

  it("같은 평가를 다시 누르면 취소되어 null", () => {
    const s = createFeedbackStore();
    s.setRating("a1", "up");
    expect(s.setRating("a1", "up").rating).toBeNull();
  });

  it("up 다음 down이면 down", () => {
    const s = createFeedbackStore();
    s.setRating("a1", "up");
    expect(s.setRating("a1", "down").rating).toBe("down");
  });

  it("setJudge는 judge를 저장하고 judgeError를 지운다", () => {
    const s = createFeedbackStore();
    s.setJudgeError("a1", "실패");
    const r = s.setJudge("a1", judge);
    expect(r.judge).toEqual(judge);
    expect(r.judgeError).toBeNull();
  });

  it("setJudgeError는 메시지를 200자로 자르고 judge를 지운다", () => {
    const s = createFeedbackStore();
    s.setJudge("a1", judge);
    const r = s.setJudgeError("a1", "오".repeat(300));
    expect(r.judge).toBeNull();
    expect(r.judgeError).toBe("오".repeat(200));
  });

  it("없는 id를 get하면 undefined", () => {
    const s = createFeedbackStore();
    expect(s.get("nope")).toBeUndefined();
  });

  it("돌려받은 레코드를 바꿔도 저장소 값은 바뀌지 않는다", () => {
    const s = createFeedbackStore();
    s.setRating("a1", "up");
    const got = s.get("a1");
    if (!got) throw new Error("레코드가 없음");
    got.rating = "down";
    expect(s.get("a1")?.rating).toBe("up");

    const listed = s.all();
    listed[0].rating = "down";
    expect(s.get("a1")?.rating).toBe("up");
  });

  it("all()은 모든 레코드를 돌려준다", () => {
    const s = createFeedbackStore();
    s.setRating("a1", "up");
    s.setRating("a2", "down");
    s.setJudge("a3", judge);
    expect(s.all().map((r) => r.answerId)).toEqual(["a1", "a2", "a3"]);
  });
});

describe("createFeedbackStore (저장소 있음)", () => {
  it("저장한 값을 두 번째 저장소가 같은 storage에서 복원한다", () => {
    const storage = fakeStorage();
    const first = createFeedbackStore(storage);
    first.setRating("a1", "up");
    first.setJudge("a1", judge);
    first.setRating("a2", "down");

    const second = createFeedbackStore(storage);
    expect(second.get("a1")).toEqual({ answerId: "a1", rating: "up", judge, judgeError: null });
    expect(second.get("a2")?.rating).toBe("down");
  });

  it("깨진 JSON이면 무시하고 빈 저장소로 시작한다", () => {
    const storage = fakeStorage({ [KEY]: "{not json[" });
    const s = createFeedbackStore(storage);
    expect(s.all()).toEqual([]);
  });

  it("setItem이 throw해도 예외 없이 메모리로 동작한다", () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    };
    const s = createFeedbackStore(storage);
    expect(() => s.setRating("a1", "up")).not.toThrow();
    expect(s.setRating("a1", "up").rating).toBeNull();
    expect(s.setRating("a2", "down").rating).toBe("down");
  });

  it("옛 형식 판정 기록(labelMismatch·inconsistent 없음)은 판정을 버리고 rating은 남긴다", () => {
    const saved = [
      { answerId: "a1", rating: "up", judge: oldFormatJudge, judgeError: null },
      { answerId: "a2", rating: "down", judge: { ...oldFormatJudge, labelMismatch: false }, judgeError: null },
      { answerId: "a3", rating: null, judge: { ...oldFormatJudge, inconsistent: false }, judgeError: null },
    ];
    const s = createFeedbackStore(fakeStorage({ [KEY]: JSON.stringify(saved) }));
    expect(s.get("a1")).toEqual({ answerId: "a1", rating: "up", judge: null, judgeError: null });
    expect(s.get("a1")?.rating).toBe("up");
    expect(s.get("a1")?.judge).toBeNull();
    expect(s.get("a2")?.rating).toBe("down");
    expect(s.get("a2")?.judge).toBeNull();
    expect(s.get("a3")?.judge).toBeNull();
  });

  it("형식이 맞지 않는 judge 값은 버리고 rating은 남긴다", () => {
    const badJudges = [
      "판정",
      123,
      {},
      { grounded: "maybe", refusalCorrect: true, reason: "x", labelMismatch: false, inconsistent: false },
      { grounded: "yes", refusalCorrect: "true", reason: "x", labelMismatch: false, inconsistent: false },
      { grounded: "yes", refusalCorrect: true, reason: 1, labelMismatch: false, inconsistent: false },
      { grounded: "yes", refusalCorrect: true, reason: "x", labelMismatch: "no", inconsistent: false },
      { grounded: "yes", refusalCorrect: true, reason: "x", labelMismatch: false, inconsistent: 0 },
      { grounded: "n/a", refusalCorrect: true, reason: "x", labelMismatch: false }, // inconsistent 누락
    ];
    const saved = badJudges.map((judge, i) => ({ answerId: `a${i}`, rating: i % 2 ? "down" : "up", judge, judgeError: null }));
    const s = createFeedbackStore(fakeStorage({ [KEY]: JSON.stringify(saved) }));
    saved.forEach((_, i) => {
      expect(s.get(`a${i}`)).toBeDefined();
      expect(s.get(`a${i}`)?.judge).toBeNull();
      expect(s.get(`a${i}`)?.rating).toBe(i % 2 ? "down" : "up");
    });
  });

  it("새 형식 판정 기록(grounded n/a 포함)은 형식 검사를 통과하면 그대로 복원한다", () => {
    const j: JudgeResult = { grounded: "n/a", refusalCorrect: true, labelMismatch: false, inconsistent: false, reason: "거절" };
    const saved = [{ answerId: "a1", rating: "up", judge: { ...j, extra: "무시" }, judgeError: null }];
    const s = createFeedbackStore(fakeStorage({ [KEY]: JSON.stringify(saved) }));
    expect(s.get("a1")?.judge).toEqual(j);
    expect(s.get("a1")?.rating).toBe("up");
  });

  it("rating이 '5'(허용되지 않은 값)인 레코드는 건너뛴다", () => {
    const bad = [
      { answerId: "ok", rating: "up", judge: null, judgeError: null },
      { answerId: "bad", rating: "5", judge: null, judgeError: null },
    ];
    const s = createFeedbackStore(fakeStorage({ [KEY]: JSON.stringify(bad) }));
    expect(s.get("ok")?.rating).toBe("up");
    expect(s.get("bad")).toBeUndefined();
  });

  it("200개를 넘기면 저장은 최대 200개만 한다", () => {
    const storage = fakeStorage();
    const s = createFeedbackStore(storage);
    for (let i = 0; i < 205; i++) s.setRating(`r${i}`, "up");

    const saved = JSON.parse(storage.map.get(KEY) as string) as unknown[];
    expect(saved.length).toBe(200);

    const restored = createFeedbackStore(storage);
    expect(restored.all().length).toBe(200);
    expect(restored.get("r0")).toBeUndefined();
    expect(restored.get("r204")?.rating).toBe("up");
  });

  it("저장 내용에는 질문·답변 본문 필드가 없다", () => {
    const storage = fakeStorage();
    const s = createFeedbackStore(storage);
    s.setRating("a1", "up");
    s.setJudge("a1", judge);
    s.setJudgeError("a2", "오류");

    const raw = storage.map.get(KEY) as string;
    expect(raw).not.toContain('"answer"');
    expect(raw).not.toContain('"question"');
  });
});

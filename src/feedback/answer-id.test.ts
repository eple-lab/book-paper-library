import { describe, expect, it } from "vitest";
import { createFeedbackStore } from "./store";
import { createAnswerIdGenerator } from "./answer-id";

describe("createAnswerIdGenerator", () => {
  it("같은 페이지 안에서는 id가 겹치지 않는다", () => {
    const next = createAnswerIdGenerator();
    const ids = Array.from({ length: 50 }, next);
    expect(new Set(ids).size).toBe(50);
  });

  it("페이지를 다시 불러온 것처럼 새 생성기를 만들면 이전 id와 겹치지 않는다", () => {
    let t = 1_000;
    const first = createAnswerIdGenerator(() => false, { now: () => t, random: () => 0.1 });
    const before = [first(), first(), first()];
    t += 5_000; // 새로고침(시간이 흐름)
    const second = createAnswerIdGenerator(() => false, { now: () => t, random: () => 0.1 });
    const after = [second(), second(), second()];
    for (const id of after) expect(before).not.toContain(id);
  });

  it("같은 순간에 시작해도 난수가 다르면 id가 다르다", () => {
    const a = createAnswerIdGenerator(() => false, { now: () => 5, random: () => 0.2 })();
    const b = createAnswerIdGenerator(() => false, { now: () => 5, random: () => 0.7 })();
    expect(a).not.toBe(b);
  });

  it("이미 기록이 있는 id는 건너뛴다", () => {
    const taken = new Set<string>();
    const probe = createAnswerIdGenerator(() => false, { now: () => 9, random: () => 0.5 });
    taken.add(probe()); // 첫 id를 이미 쓴 것으로 표시
    const next = createAnswerIdGenerator((id) => taken.has(id), { now: () => 9, random: () => 0.5 });
    const id = next();
    expect(taken.has(id)).toBe(false);
  });

  it("값이 비정상이어도(0, 큰 값) 문자열 id를 만든다", () => {
    for (const r of [0, 0.999999]) {
      const id = createAnswerIdGenerator(() => false, { now: () => 0, random: () => r })();
      expect(id).toMatch(/^a[0-9a-z]+-1$/);
    }
  });
});

describe("새로고침 뒤 새 답변은 빈 기록으로 시작한다 (BUG-04)", () => {
  it("이전 페이지의 평가·판정이 새 id에 물려지지 않는다", () => {
    const memory = new Map<string, string>();
    const storage = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v) };

    // 첫 페이지: 답변 하나에 '별로예요'와 판정을 남긴다
    const store1 = createFeedbackStore(storage);
    const next1 = createAnswerIdGenerator((id) => !!store1.get(id), { now: () => 100, random: () => 0.3 });
    const oldId = next1();
    store1.setRating(oldId, "down");
    store1.setJudge(oldId, { grounded: "yes", refusalCorrect: true, labelMismatch: false, inconsistent: false, reason: "이전" });

    // 새로고침: 같은 sessionStorage를 읽는 새 저장소와 새 생성기
    const store2 = createFeedbackStore(storage);
    const next2 = createAnswerIdGenerator((id) => !!store2.get(id), { now: () => 7_000, random: () => 0.3 });
    const newId = next2();

    expect(newId).not.toBe(oldId);
    expect(store2.get(newId)).toBeUndefined();
    expect(store2.get(oldId)?.rating).toBe("down"); // 이전 기록 자체는 그대로 남는다
  });

  it("같은 시각·난수로 id가 우연히 겹쳐도 기록이 있으면 건너뛴다", () => {
    const memory = new Map<string, string>();
    const storage = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v) };
    const store1 = createFeedbackStore(storage);
    const same = { now: () => 42, random: () => 0.4 };
    const oldId = createAnswerIdGenerator(() => false, same)();
    store1.setRating(oldId, "up");

    const store2 = createFeedbackStore(storage);
    const newId = createAnswerIdGenerator((id) => !!store2.get(id), same)();
    expect(newId).not.toBe(oldId);
    expect(store2.get(newId)).toBeUndefined();
  });
});

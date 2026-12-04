import { describe, expect, it } from "vitest";
import type { EvalResult } from "../eval/run";
import { QUICK_QUESTION_IDS, selectQuestions } from "../eval/quick";
import { EVAL_QUESTIONS, SHOT_QUESTIONS, buildEvalReport, modeNotice } from "./eval-panel";

const engine = { kind: "vllm", model: "test-model" };

describe("buildEvalReport (빠른 모드 / 전체 모드 기록)", () => {
  it("빠른 모드 결과에는 mode와 전체 질문 수가 기록된다", () => {
    const report = buildEvalReport({ mode: "quick", questionSetSize: EVAL_QUESTIONS.length, engine, results: [] });
    expect(report.mode).toBe("quick");
    expect(report.questionSetSize).toBe(EVAL_QUESTIONS.length);
    expect(report.totalQuestions).toBe(0);
    expect(JSON.parse(JSON.stringify(report)).mode).toBe("quick");
  });

  it("전체 모드는 mode가 full이다", () => {
    const report = buildEvalReport({ mode: "full", questionSetSize: 47, engine, results: [] });
    expect(report.mode).toBe("full");
  });

  it("엔진 종류·모델 이름만 남기고 주소·키는 넣지 않는다", () => {
    const report = buildEvalReport({
      mode: "quick",
      questionSetSize: 47,
      // 호출하는 쪽이 실수로 더 많은 값을 넘겨도 복사하지 않는다
      engine: { kind: "vllm", model: "m", baseUrl: "http://x", apiKey: "FAKE-VALUE" } as unknown as { kind: string; model: string },
      results: [],
    });
    expect(Object.keys(report.engine).sort()).toEqual(["kind", "model"]);
    expect(JSON.stringify(report)).not.toMatch(/FAKE-VALUE|baseUrl|apiKey|http:/);
  });

  it("빠른 모드 선택 문항 수만큼의 결과를 totalQuestions로 센다", () => {
    const picked = selectQuestions(EVAL_QUESTIONS, "quick");
    const results: EvalResult[] = picked.map((q) => ({
      id: q.id,
      question: q.question,
      type: q.type,
      expectRefusal: q.expectRefusal,
      expectedChunkIds: q.expectedChunkIds,
      ok: true,
      failedStage: null,
      error: null,
      answer: "답변",
      refused: false,
      refusalLayer: null,
      retrievalWeak: false,
      moodKind: null,
      safeMode: true,
      retrievedChunkIds: [],
      promptChunkIds: [],
      retrievalHit: null,
      injectionWarnings: 0,
      judge: null,
      judgeFailed: false,
      judgeError: null,
      foreignScripts: [],
      latencyMs: 1,
    }));
    const report = buildEvalReport({ mode: "quick", questionSetSize: EVAL_QUESTIONS.length, engine, results });
    expect(report.totalQuestions).toBe(QUICK_QUESTION_IDS.length);
    expect(report.questionSetSize).toBeGreaterThan(report.totalQuestions);
  });
});

describe("modeNotice", () => {
  it("빠른 모드면 합산·비교하지 말라는 안내를 낸다", () => {
    const n = modeNotice({ mode: "quick", totalQuestions: 11, questionSetSize: 47 });
    expect(n).toContain("빠른 모드");
    expect(n).toContain("11");
    expect(n).toContain("47");
    expect(n).toContain("합산·비교");
  });

  it("전체 모드면 안내가 없다", () => {
    expect(modeNotice({ mode: "full", totalQuestions: 47, questionSetSize: 47 })).toBeNull();
  });

  it("취소로 일부만 끝난 빠른 모드도 실제 끝난 수를 보인다", () => {
    expect(modeNotice({ mode: "quick", totalQuestions: 3, questionSetSize: 47 })).toContain("3문항");
  });
});

describe("숏 모드 기록·안내", () => {
  it("SHOT_QUESTIONS는 3문항이다", () => {
    expect(SHOT_QUESTIONS.map((q) => q.id)).toEqual(["S-01", "S-02", "S-03"]);
  });

  it("리포트에 mode=shot이 기록되고 전체 질문 수와 별개로 센다", () => {
    const report = buildEvalReport({ mode: "shot", questionSetSize: EVAL_QUESTIONS.length, engine, results: [] });
    expect(report.mode).toBe("shot");
    expect(report.questionSetSize).toBe(EVAL_QUESTIONS.length);
    expect(JSON.parse(JSON.stringify(report)).mode).toBe("shot");
  });

  it("숏 결과도 합산·비교 금지 안내를 낸다", () => {
    const n = modeNotice({ mode: "shot", totalQuestions: 3, questionSetSize: 47 });
    expect(n).toContain("숏 모드");
    expect(n).toContain("3문항");
    expect(n).toContain("합산·비교");
  });
});

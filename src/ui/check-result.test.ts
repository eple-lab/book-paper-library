import { describe, expect, it } from "vitest";
import { createCheckResult } from "./check-result";
import type { ResultTone } from "./check-result";

function setup() {
  const view = { text: "", tone: null as ResultTone };
  const cr = createCheckResult((text, tone) => {
    view.text = text;
    view.tone = tone;
  });
  return { view, cr };
}

describe("createCheckResult", () => {
  it("확인이 끝나면 결과 문구를 보여 준다", () => {
    const { view, cr } = setup();
    const t = cr.start();
    expect(view.text).toBe("확인 중…");
    expect(cr.show(t, "연결되었어요.", "ok")).toBe(true);
    expect(view).toEqual({ text: "연결되었어요.", tone: "ok" });
  });

  it("설정 값이 바뀌면 이전 '연결되었어요.' 문구가 사라진다", () => {
    const { view, cr } = setup();
    cr.show(cr.start(), "연결되었어요.", "ok");
    cr.invalidate();
    expect(view).toEqual({ text: "", tone: null });
  });

  it("확인 중에 설정이 바뀌면 늦게 온 이전 결과는 보여 주지 않는다", () => {
    const { view, cr } = setup();
    const t = cr.start();
    cr.invalidate();
    expect(cr.show(t, "연결되었어요.", "ok")).toBe(false);
    expect(view).toEqual({ text: "", tone: null });
  });

  it("값을 여러 번 고쳐도 새로 시작한 확인의 결과는 보여 준다", () => {
    const { view, cr } = setup();
    cr.invalidate();
    cr.invalidate();
    const t = cr.start();
    expect(cr.show(t, "인증에 실패했어요.", "bad")).toBe(true);
    expect(view).toEqual({ text: "인증에 실패했어요.", tone: "bad" });
  });

  it("지운 뒤 다시 지워도 문제없다", () => {
    const { view, cr } = setup();
    cr.invalidate();
    cr.invalidate();
    expect(view).toEqual({ text: "", tone: null });
  });
});

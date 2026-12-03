import { describe, expect, it } from "vitest";
import { firstLineOf, hasMarkerInFirstLine, isFirstLineReady, resolveMarker, stripMarkers } from "./marker";

describe("표식 감지: 변형", () => {
  const variants = ["[REFUSAL]", "**[REFUSAL]**", "[refusal]", "REFUSAL", "`REFUSAL`", "**REFUSAL**", "[ REFUSAL ]", "【REFUSAL】", "REFUSAL:", "  [REFUSAL]  ", "# REFUSAL", "> [Refusal]"];
  for (const v of variants) {
    it(`첫 줄 "${v}" → 거절, 표식 제거`, () => {
      const r = resolveMarker(`${v}\n서재 범위 밖이에요.`);
      expect(r.refused).toBe(true);
      expect(r.text).toBe("서재 범위 밖이에요.");
      expect(r.text).not.toMatch(/refusal/i);
    });
  }

  it("표식과 문장이 한 줄에 있어도 잡는다", () => {
    const r = resolveMarker("[REFUSAL] 서재 범위 밖이에요.");
    expect(r.refused).toBe(true);
    expect(r.text).toBe("서재 범위 밖이에요.");
  });

  it("앞에 빈 줄이 있어도 첫 줄로 본다", () => {
    expect(resolveMarker("\n\n[REFUSAL]\n범위 밖").refused).toBe(true);
  });

  it("문장 중간 표식은 거절로 보지 않지만 지운다", () => {
    const r = resolveMarker("추천 드려요.\n여기에 [REFUSAL] 이 섞였어요.");
    expect(r.refused).toBe(false);
    expect(r.text).not.toMatch(/refusal/i);
    expect(r.text).toContain("추천 드려요.");
  });

  it("표식이 없으면 본문을 바꾸지 않는다", () => {
    const body = "마음이 지칠 때는 『마음』을 권해요 [BP-003]";
    expect(resolveMarker(body)).toEqual({ refused: false, text: body, markerIgnored: false });
  });
});

describe("표식 감지: 자료 id를 붙인 추천", () => {
  it("표식이 있어도 실제 자료 id가 붙은 추천이면 추천으로 처리한다", () => {
    const r = resolveMarker("[REFUSAL]\n『마음』을 권해요 [BP-003]");
    expect(r).toEqual({ refused: false, text: "『마음』을 권해요 [BP-003]", markerIgnored: true });
  });

  it("knownIds가 있으면 지어낸 id는 센다고 보지 않는다", () => {
    expect(resolveMarker("[REFUSAL]\n이 책을 권해요 [BP-999]", ["BP-003"]).refused).toBe(true);
    expect(resolveMarker("[REFUSAL]\n이 책을 권해요 [BP-003]", ["BP-003"]).refused).toBe(false);
  });

  it("id가 대괄호 밖에 있으면 인용으로 보지 않는다", () => {
    expect(resolveMarker("[REFUSAL]\nBP-003 은 어떨까요").refused).toBe(true);
  });
});

describe("표식 감지: 이상한 입력", () => {
  it("빈 값·문자열이 아닌 값", () => {
    expect(resolveMarker("")).toEqual({ refused: false, text: "", markerIgnored: false });
    expect(resolveMarker(null as unknown as string)).toEqual({ refused: false, text: "", markerIgnored: false });
    expect(resolveMarker(undefined as unknown as string).refused).toBe(false);
    expect(stripMarkers(5 as unknown as string)).toBe("");
    expect(firstLineOf(null as unknown as string)).toBe("");
  });

  it("특수문자·HTML이 섞여도 그대로 둔다(화면에는 textContent로 넣는다)", () => {
    const r = resolveMarker("[REFUSAL]\n<img src=x onerror=alert(1)> `~*_");
    expect(r.refused).toBe(true);
    expect(r.text).toContain("<img src=x onerror=alert(1)>");
  });

  it("아주 긴 답변도 빠르다", () => {
    const long = `[REFUSAL]\n${"가".repeat(500000)}`;
    const t0 = Date.now();
    expect(resolveMarker(long).refused).toBe(true);
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("표식이 여러 번 나와도 모두 지운다", () => {
    expect(stripMarkers("[REFUSAL]\nA\n**[REFUSAL]**\nB")).not.toMatch(/refusal/i);
  });
});

describe("첫 줄 지연", () => {
  it("줄바꿈이 없고 40자 미만이면 계속 모은다", () => {
    expect(isFirstLineReady("[REFU")).toBe(false);
    expect(isFirstLineReady("[REFUSAL]")).toBe(false);
    expect(isFirstLineReady("")).toBe(false);
    expect(isFirstLineReady(null as unknown as string)).toBe(false);
  });

  it("줄바꿈이 나오면 끝낸다", () => {
    expect(isFirstLineReady("[REFUSAL]\n")).toBe(true);
  });

  it("40자가 모이면 끝낸다(경계값)", () => {
    expect(isFirstLineReady("가".repeat(39))).toBe(false);
    expect(isFirstLineReady("가".repeat(40))).toBe(true);
    expect(isFirstLineReady("가".repeat(10), 10)).toBe(true);
  });

  it("앞의 공백·빈 줄은 글자 수에 넣지 않는다", () => {
    expect(isFirstLineReady("   \n   ")).toBe(false);
    expect(isFirstLineReady(`${" ".repeat(100)}가`)).toBe(false);
  });

  it("첫 줄 검사: 첫 줄만 본다", () => {
    expect(hasMarkerInFirstLine("[REFUSAL]\n본문")).toBe(true);
    expect(hasMarkerInFirstLine("본문\n[REFUSAL]")).toBe(false);
    expect(firstLineOf("  \n첫 줄\n둘째 줄")).toBe("첫 줄");
  });
});

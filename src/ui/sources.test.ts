import { describe, expect, it } from "vitest";
import { methodLabel } from "./sources";

describe("methodLabel", () => {
  it("아는 값은 그대로, title은 제목 색인으로 보인다", () => {
    expect(methodLabel("vector")).toBe("vector");
    expect(methodLabel("bm25")).toBe("bm25");
    expect(methodLabel("title")).toBe("제목 색인");
    expect(methodLabel("pick")).toBe("서재지기 추천");
  });

  it("모르는 값이나 이상한 값이 와도 깨지지 않는다", () => {
    expect(methodLabel("future-method")).toBe("future-method");
    expect(methodLabel("가".repeat(100)).length).toBe(30);
    expect(methodLabel("")).toBe("알 수 없음");
    expect(methodLabel(undefined)).toBe("알 수 없음");
    expect(methodLabel(null)).toBe("알 수 없음");
    expect(methodLabel(7)).toBe("알 수 없음");
    expect(methodLabel({})).toBe("알 수 없음");
  });
});

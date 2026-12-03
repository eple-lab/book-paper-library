import { describe, expect, it } from "vitest";
import { extractCitedIds, partitionSources } from "./citations";
import type { SearchHit } from "../types";

const hit = (id: string): SearchHit => ({ id, section: "s", score: 1, method: "bm25" });
const hits = [hit("BP-003"), hit("BP-007"), hit("BP-012")];

describe("extractCitedIds", () => {
  it("인용이 없으면 []", () => {
    expect(extractCitedIds("추천할 책이 없어요.")).toEqual([]);
    expect(extractCitedIds("")).toEqual([]);
  });
  it("대괄호 안의 id만 인용으로 본다", () => {
    expect(extractCitedIds("『마음』을 권해요 [BP-003]")).toEqual(["BP-003"]);
    expect(extractCitedIds("BP-003 은 괄호 밖이라 인용이 아니에요")).toEqual([]);
  });
  it("여러 개와 쉼표로 묶은 인용, 처음 나온 순서", () => {
    expect(extractCitedIds("[BP-012] 먼저, 그리고 [BP-003, BP-007]")).toEqual(["BP-012", "BP-003", "BP-007"]);
  });
  it("같은 id가 반복돼도 한 번만", () => {
    expect(extractCitedIds("[BP-003] ... [BP-003] ... [BP-003]")).toEqual(["BP-003"]);
  });
  it("문자열이 아니거나 이상한 괄호는 안전하게 무시", () => {
    expect(extractCitedIds(undefined as unknown as string)).toEqual([]);
    expect(extractCitedIds("[BP-003")).toEqual([]);
    expect(extractCitedIds("[]")).toEqual([]);
    expect(extractCitedIds("[bp-003]")).toEqual([]);
  });
  it("아주 긴 본문도 처리한다", () => {
    const long = "가 ".repeat(50_000) + "[BP-003]";
    expect(extractCitedIds(long)).toEqual(["BP-003"]);
  });
});

describe("partitionSources", () => {
  it("인용 0개: 모두 미사용", () => {
    const g = partitionSources("인용 없는 답", hits);
    expect(g.cited).toEqual([]);
    expect(g.unused.map((h) => h.id)).toEqual(["BP-003", "BP-007", "BP-012"]);
  });
  it("인용 1개: 그 자료가 인용됨, 나머지는 미사용(검색 순서 유지)", () => {
    const g = partitionSources("마음을 읽어 보세요 [BP-003]", hits);
    expect(g.cited.map((h) => h.id)).toEqual(["BP-003"]);
    expect(g.unused.map((h) => h.id)).toEqual(["BP-007", "BP-012"]);
  });
  it("인용 여러 개: 인용 순서대로 앞에", () => {
    const g = partitionSources("[BP-012] 그리고 [BP-003]", hits);
    expect(g.cited.map((h) => h.id)).toEqual(["BP-012", "BP-003"]);
    expect(g.unused.map((h) => h.id)).toEqual(["BP-007"]);
  });
  it("검색 결과에 없는 id를 인용하면 칩을 만들지 않는다", () => {
    const g = partitionSources("[BP-999] 와 [BP-007]", hits);
    expect(g.cited.map((h) => h.id)).toEqual(["BP-007"]);
    expect(g.unused.map((h) => h.id)).toEqual(["BP-003", "BP-012"]);
  });
  it("같은 id 반복은 한 번만", () => {
    const g = partitionSources("[BP-003] [BP-003]", hits);
    expect(g.cited).toHaveLength(1);
    expect(g.unused).toHaveLength(2);
  });
  it("검색 결과가 비어 있으면 둘 다 빈 목록", () => {
    expect(partitionSources("[BP-003]", [])).toEqual({ cited: [], unused: [] });
  });
});

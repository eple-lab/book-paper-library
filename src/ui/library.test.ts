import { describe, expect, it } from "vitest";
import type { Chunk } from "../types";
import { filterByKind } from "./library";

const c = (id: string, kind: "book" | "paper") => ({ id, kind }) as unknown as Chunk;
const all = [c("BP-001", "book"), c("BP-009", "paper"), c("BP-002", "book")];

describe("filterByKind", () => {
  it("전체는 그대로, 책·논문은 종류별로 순서를 지킨다", () => {
    expect(filterByKind(all, "all").map((x) => x.id)).toEqual(["BP-001", "BP-009", "BP-002"]);
    expect(filterByKind(all, "book").map((x) => x.id)).toEqual(["BP-001", "BP-002"]);
    expect(filterByKind(all, "paper").map((x) => x.id)).toEqual(["BP-009"]);
    expect(filterByKind([], "book")).toEqual([]);
  });
});

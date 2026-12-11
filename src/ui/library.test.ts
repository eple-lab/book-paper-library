import { describe, expect, it } from "vitest";
import type { Chunk } from "../types";
import { filterByKind, libraryItemModel } from "./library";

const book = {
  id: "BP-001",
  kind: "book",
  title: "책 제목",
  section: "1장",
  url: "https://example.com/a",
} as unknown as Chunk;

describe("libraryItemModel", () => {
  it("책은 shelf-tag book, 논문은 shelf-tag paper와 한국어 이름표를 쓴다", () => {
    expect(libraryItemModel(book).tagCls).toBe("shelf-tag book");
    expect(libraryItemModel(book).tagText).toBe("책");
    const paper = { ...book, kind: "paper" } as unknown as Chunk;
    expect(libraryItemModel(paper).tagCls).toBe("shelf-tag paper");
    expect(libraryItemModel(paper).tagText).toBe("논문");
  });

  it("제목과 '주제 · id' 줄, 출처 주소를 담는다", () => {
    const m = libraryItemModel(book);
    expect(m.title).toContain("책 제목");
    expect(m.meta).toBe("1장 · BP-001");
    expect(m.href).toBe("https://example.com/a");
  });

  it("http(s)가 아닌 주소와 빈 주소는 링크 없음(null)이다", () => {
    expect(libraryItemModel({ ...book, url: "javascript:alert(1)" } as unknown as Chunk).href).toBeNull();
    expect(libraryItemModel({ ...book, url: "" } as unknown as Chunk).href).toBeNull();
  });
});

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

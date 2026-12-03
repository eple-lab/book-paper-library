import { readFileSync } from "node:fs";
import { describe, it, expect, vi, afterEach } from "vitest";
import { loadChunks } from "./data";

afterEach(() => {
  vi.unstubAllGlobals();
});

const readJson = (name: string): unknown => JSON.parse(readFileSync(`public/data/${name}`, "utf8"));

/** 실제 배포 파일이 새 스키마 검증을 통과하는지 확인한다(검증에서 조용히 빠지는 행이 없어야 한다). */
describe("공개 청크 파일이 스키마 검증을 통과한다", () => {
  it("chunks.json의 15개 행이 모두 로딩된다", async () => {
    const body = readJson("chunks.json");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => body })));
    const r = await loadChunks();
    expect(r.source).toBe("chunks.json");
    expect(r.chunks).toHaveLength((body as unknown[]).length);
    expect(r.chunks).toHaveLength(15);
    for (const c of r.chunks) expect(c.authors?.length ?? 0).toBeGreaterThan(0);
  });

  it("chunks.sample.json이 chunks.json이 없을 때 대신 로딩된다", async () => {
    const body = readJson("chunks.sample.json");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("chunks.sample.json")
          ? { ok: true, json: async () => body }
          : { ok: false, json: async () => [] },
      ),
    );
    const r = await loadChunks();
    expect(r.source).toBe("chunks.sample.json");
    expect(r.chunks).toHaveLength((body as unknown[]).length);
    expect(r.chunks.length).toBeGreaterThan(0);
  });
});

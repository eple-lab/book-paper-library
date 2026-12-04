// 앱의 검색·거절 판단 코드(src/search, src/rag/retrieve.ts, src/refusal)를 복사하지 않고 그대로 불러온다.
// vite로 TypeScript 소스를 임시 폴더에 묶은 뒤 import한다(실행마다 새로 만들고 끝나면 지운다).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";

export async function loadAppSearch() {
  const outDir = mkdtempSync(join(tmpdir(), "bpl-eval-"));
  try {
    await build({
      configFile: false,
      logLevel: "silent",
      build: {
        ssr: true,
        outDir,
        emptyOutDir: true,
        minify: false,
        rollupOptions: {
          input: { search: "src/search/index.ts", retrieve: "src/rag/retrieve.ts", refusal: "src/refusal/index.ts" },
          output: { format: "es", entryFileNames: "[name].mjs" },
        },
      },
    });
    const search = await import(pathToFileURL(join(outDir, "search.mjs")).href);
    const refusal = await import(pathToFileURL(join(outDir, "refusal.mjs")).href);
    const { retrieve } = await import(pathToFileURL(join(outDir, "retrieve.mjs")).href);
    return { ...search, ...refusal, retrieve };
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

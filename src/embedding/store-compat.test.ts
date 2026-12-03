import { describe, expect, it } from "vitest";
import { EMBED_MODEL_REPO } from "./config";
import { DEFAULT_DOC_PREFIX } from "./prefix";
import { storeSafeReason } from "./store-compat";

describe("storeSafeReason", () => {
  it("모델·접두어가 맞으면 빈 문자열(안전 모드 아님)", () => {
    expect(storeSafeReason({ model: EMBED_MODEL_REPO, docPrefix: DEFAULT_DOC_PREFIX })).toBe("");
  });
  it("벡터 파일이 없으면 이유를 돌려준다", () => {
    expect(storeSafeReason(null)).toBe("벡터 파일 없음");
    expect(storeSafeReason(undefined)).toBe("벡터 파일 없음");
  });
  it("모델이 다르면 모델 불일치", () => {
    expect(storeSafeReason({ model: "other/model", docPrefix: DEFAULT_DOC_PREFIX })).toBe("벡터 파일 모델 불일치");
    expect(storeSafeReason({ model: "", docPrefix: DEFAULT_DOC_PREFIX })).toBe("벡터 파일 모델 불일치");
  });
  it("접두어가 다르거나 비어 있으면 접두어 불일치", () => {
    expect(storeSafeReason({ model: EMBED_MODEL_REPO, docPrefix: "x: " })).toBe("벡터 파일 접두어 불일치");
    expect(storeSafeReason({ model: EMBED_MODEL_REPO, docPrefix: "" })).toBe("벡터 파일 접두어 불일치");
  });
  it("모델과 접두어가 모두 다르면 모델 불일치를 먼저 알린다", () => {
    expect(storeSafeReason({ model: "other", docPrefix: "" })).toBe("벡터 파일 모델 불일치");
  });
});

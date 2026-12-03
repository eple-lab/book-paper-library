import { describe, expect, it } from "vitest";
import { INSECURE_KEY_WARNING, shouldWarnInsecureKey } from "./key-safety";

describe("shouldWarnInsecureKey", () => {
  it("키가 있고 외부 http 주소면 경고한다", () => {
    expect(shouldWarnInsecureKey("http://vllm.test:8000", true)).toBe(true);
    expect(shouldWarnInsecureKey("  HTTP://Vllm.Test/v1  ", true)).toBe(true);
    expect(shouldWarnInsecureKey("http://192.0.2.10:8000", true)).toBe(true);
  });

  it("키가 없으면 경고하지 않는다", () => {
    expect(shouldWarnInsecureKey("http://vllm.test:8000", false)).toBe(false);
  });

  it("https 주소는 경고하지 않는다", () => {
    expect(shouldWarnInsecureKey("https://vllm.test", true)).toBe(false);
  });

  it("내 컴퓨터(localhost, 127.0.0.1, ::1)의 http는 경고하지 않는다", () => {
    for (const u of ["http://localhost:8000", "http://LOCALHOST", "http://127.0.0.1:11434", "http://[::1]:8000"]) {
      expect(shouldWarnInsecureKey(u, true)).toBe(false);
    }
  });

  it("localhost를 흉내 낸 외부 주소는 경고한다", () => {
    expect(shouldWarnInsecureKey("http://localhost.evil.test", true)).toBe(true);
    expect(shouldWarnInsecureKey("http://127.0.0.1.evil.test", true)).toBe(true);
  });

  it("빈 값·깨진 주소·스킴 없는 주소는 예외 없이 false", () => {
    for (const u of ["", "   ", "not a url", "vllm.test:8000", "ftp://x.test", "http://"]) {
      expect(shouldWarnInsecureKey(u, true)).toBe(false);
    }
  });

  it("경고 문구는 키 값 없이 고정 문구이고 http://를 안내한다", () => {
    expect(INSECURE_KEY_WARNING).toContain("https");
    expect(INSECURE_KEY_WARNING).toContain("키가 그대로 전송");
  });
});

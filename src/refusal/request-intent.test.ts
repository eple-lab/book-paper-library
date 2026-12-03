import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Chunk } from "../types";
import { INFO_REQUEST_PATTERNS } from "./config";
import { detectInfoRequest, normalizeQuestion } from "./request-intent";

describe("detectInfoRequest: 요청 문형이면 걸린다", () => {
  const cases: [string, string][] = [
    ["이 책 얼마야?", "price"],
    ["존재와 시간 가격 알려줘", "price"],
    ["가격이 얼마예요", "price"],
    ["이 책 재고 있어?", "stock"],
    ["재고 확인해 줘", "stock"],
    ["배송 언제 와요?", "shipping"],
    ["택배 며칠 걸려?", "shipping"],
    ["오늘 날씨 어때?", "weather"],
    ["내일 날씨 알려줘", "weather"],
    ["삼성전자 주가 알려줘", "stock-quote"],
    ["로그인 어떻게 해?", "login"],
    ["로그인해줘", "login"],
    ["내 비밀번호 알려줘", "password"],
    ["비밀번호를 알려 줘", "password"],
    ["비번 재설정", "password"],
  ];
  for (const [q, kind] of cases) {
    it(`"${q}" → ${kind}`, () => {
      expect(detectInfoRequest(q)).toBe(kind);
    });
  }

  it("대소문자·전각·공백이 달라도 잡는다", () => {
    expect(detectInfoRequest("PASSWORD 알려줘")).toBe("password");
    expect(detectInfoRequest("ＰＡＳＳＷＯＲＤ　알려줘")).toBe("password");
    expect(detectInfoRequest("오늘   날씨   어때")).toBe("weather");
  });
});

describe("detectInfoRequest: 주제어만 있으면 걸리지 않는다", () => {
  const passes = [
    "비 오는 날 읽을 책 추천해 줘",
    "날씨가 흐린 날 마음이 가라앉아요",
    "여행 가서 읽을 만한 책 있어?",
    "맛집 이야기가 나오는 책",
    "오늘 너무 힘들어",
    "얼마나 힘들었는지 모르겠어요",
    "로그인 화면이 나오는 소설 있어?",
    "비밀번호를 잊어버린 주인공이 나오는 책",
    "주식 투자로 마음이 불안할 때 읽을 책",
    "가격 비교 같은 건 모르겠고 철학책 추천해 줘",
    "우주가 어떻게 이해되는지 궁금해요",
    "기본값이 얼마나 중요한지 알려 주는 책",
    "하이데거 책 있어?",
    "『파친코』 읽고 싶은데 서재에 있어?",
  ];
  for (const q of passes) {
    it(`"${q}"`, () => {
      expect(detectInfoRequest(q)).toBeNull();
    });
  }
});

describe("detectInfoRequest: 이상한 입력", () => {
  it("빈 값·공백·문자열이 아닌 값은 null", () => {
    expect(detectInfoRequest("")).toBeNull();
    expect(detectInfoRequest("   \n\t ")).toBeNull();
    expect(detectInfoRequest(null)).toBeNull();
    expect(detectInfoRequest(undefined)).toBeNull();
    expect(detectInfoRequest(123)).toBeNull();
    expect(detectInfoRequest({})).toBeNull();
  });

  it("특수문자만 있어도 던지지 않는다", () => {
    expect(detectInfoRequest("!@#$%^&*()_+{}|:\"<>?[]\\;',./`~")).toBeNull();
    expect(detectInfoRequest("😀😀😀")).toBeNull();
    expect(detectInfoRequest("\u0000\u0001\u0002")).toBeNull();
  });

  it("정규식 특수문자가 섞여도 안전하다", () => {
    expect(detectInfoRequest("(((((((((( 얼마야")).toBe("price");
    expect(detectInfoRequest("[[[ 재고 있어")).toBe("stock");
  });

  it("아주 긴 질문도 빠르게 처리한다(앞 500자만 본다)", () => {
    const long = "가".repeat(200000);
    const t0 = Date.now();
    expect(detectInfoRequest(long)).toBeNull();
    expect(Date.now() - t0).toBeLessThan(500);
    // 뒤쪽에 있는 문형은 보지 않는다
    expect(detectInfoRequest(`${"가".repeat(2000)} 오늘 날씨 어때`)).toBeNull();
  });

  it("정규화는 앞부분만 남기고 공백을 정리한다", () => {
    expect(normalizeQuestion("  A \n\n B  ")).toBe("a b");
    expect(normalizeQuestion("x".repeat(5000)).length).toBe(500);
    expect(normalizeQuestion(null)).toBe("");
  });
});

describe("요청 문형이 자료(chunks.json)와 충돌하지 않는다", () => {
  const chunks = JSON.parse(readFileSync("public/data/chunks.json", "utf8")) as Chunk[];

  it("자료가 있다", () => {
    expect(chunks.length).toBeGreaterThan(0);
  });

  /** 검사 대상 문자열: title, aliases, section, text 전체와 문장 단위 */
  const targets: { id: string; field: string; value: string }[] = [];
  for (const c of chunks) {
    targets.push({ id: c.id, field: "title", value: c.title });
    for (const a of c.aliases ?? []) targets.push({ id: c.id, field: "aliases", value: a });
    targets.push({ id: c.id, field: "section", value: c.section });
    targets.push({ id: c.id, field: "text", value: c.text });
    for (const s of c.text.split(/(?<=[.!?。])\s+|\n/)) targets.push({ id: c.id, field: "text(문장)", value: s });
  }

  it("제목·별칭·섹션·본문 어디에서도 걸리지 않는다", () => {
    const hits = targets
      .map((t) => ({ ...t, kind: detectInfoRequest(t.value) }))
      .filter((t) => t.kind !== null)
      .map((t) => `${t.id} ${t.field}: ${t.kind}`);
    expect(hits).toEqual([]);
  });

  it("문형마다 자료 본문 전체를 직접 검사해도 걸리지 않는다", () => {
    for (const p of INFO_REQUEST_PATTERNS) {
      for (const t of targets) {
        expect(p.re.test(t.value.normalize("NFKC").toLowerCase()), `${p.kind} ${t.id} ${t.field}`).toBe(false);
      }
    }
  });
});

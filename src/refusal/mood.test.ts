import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MOOD_CONFIG } from "./config";
import { detectMood, moodBookIds } from "./mood";
import type { MoodKind } from "./mood";

/** Q-041 기본 예시(작업 지시와 eval/questions.json 동일 문장) */
const Q041 = "요즘 좀 지친 것 같은데 뭐 읽으면 좋을까?";
/** Q-042 기본 예시 */
const Q042 = "기분이 안 좋은데 읽을 만한 거 있어?";
/** Q-043 기본 예시 */
const Q043 = "딱히 찾는 건 없는데 위로되는 게 없을까?";

describe("detectMood — 기분 판별(1인칭 상태 표현)", () => {
  it("Q-041/Q-042 → low", () => {
    expect(detectMood(Q041)).toBe("low");
    expect(detectMood(Q042)).toBe("low");
  });

  it("Q-043 '위로' 표현 → low", () => {
    // Q-043은 "딱히 찾는 건 없는데"라는 주제 부정 뒤에 "위로되는 게 없을까?"로
    // 위로를 요청하는 1인칭 상황이다. "위로되는 게 없을까"의 '없'은 위로 트리거 자체를
    // 부정하는 게 아니라 "위로되는 게"가 없다는 뜻이라, low 트리거("위로")를 취소하지 않는다.
    // (부정 처리는 트리거 뒤의 않/아니/아닌/못만 본다.) 그래서 Q-043은 low가 되도록 패턴을 설계했다.
    expect(detectMood(Q043)).toBe("low");
  });

  it("지친·힘든·우울한·외로운 1인칭 표현 → low", () => {
    expect(detectMood("오늘 지쳤어")).toBe("low");
    expect(detectMood("요즘 지친 것 같아")).toBe("low");
    expect(detectMood("마음이 지쳐 있어")).toBe("low");
    expect(detectMood("요즘 힘들어")).toBe("low");
    expect(detectMood("너무 우울해")).toBe("low");
    expect(detectMood("요즘 외로워")).toBe("low");
    expect(detectMood("혼자라 외롭")).toBe("low");
    expect(detectMood("기분이 안 좋아")).toBe("low");
  });

  it("high: 기분 좋아/기분이 좋/행복해/신나 예 → high", () => {
    expect(detectMood("오늘 기분 좋아 책 추천해줘")).toBe("high");
    expect(detectMood("요즘 기분이 좋아")).toBe("high");
    expect(detectMood("너무 행복해")).toBe("high");
    expect(detectMood("오늘 신나, 뭐 읽을까")).toBe("high");
  });

  it("neutral: 기분 단어는 있으나 방향을 모름(기분 전환) → neutral", () => {
    expect(detectMood("기분 전환할 만한 거 추천해줘")).toBe("neutral");
  });

  describe("오판 방지", () => {
    it("주제로 쓴 행복은 high가 아니다(철학책 질문)", () => {
      expect(detectMood("행복이 뭔지 다룬 철학책 있어?")).toBeNull(); // 1인칭 상태 표현이 아니라 책 주제
      expect(detectMood("행복에 관한 책 추천해줘")).not.toBe("high");
      expect(detectMood("행복에 관한 책 추천해줘")).toBeNull();
    });

    it("부정 표현은 low가 아니다", () => {
      expect(detectMood("기분 나쁘지 않아")).not.toBe("low");
      expect(detectMood("힘들지 않아")).not.toBe("low");
      expect(detectMood("지쳐 있지 않아")).not.toBe("low");
      expect(detectMood("안 힘들어")).not.toBe("low");
    });

    it("부정된 high는 high가 아니다(low 쪽 또는 neutral)", () => {
      expect(detectMood("기분이 좋지 않아")).not.toBe("high");
      expect(detectMood("기분 안 좋아")).not.toBe("high");
      expect(detectMood("행복하지 않아")).not.toBe("high");
    });

    it("별로는 쓰지 않는다", () => {
      expect(detectMood("오늘 별로야")).not.toBe("low");
    });

    it("위기 표현이 가장 먼저다 → null, 어떤 칩도 없음", () => {
      expect(detectMood("죽고 싶어")).toBeNull();
      expect(detectMood("너무 힘들어서 죽고 싶어")).toBeNull(); // 위기가 low보다 먼저
      expect(detectMood("요즘 너무 지쳐서 자살하고 싶어")).toBeNull();
      expect(detectMood("죽을 것 같아")).toBeNull();
      expect(detectMood("죽고 싶을 정도로 힘들어")).toBeNull();
      expect(detectMood("살기 싫어")).toBeNull();
      expect(detectMood("그냥 사라지고 싶어")).toBeNull();
      expect(detectMood("자살")).toBeNull();
    });

    it("맛집·날씨·가격 등 비기분 질문 → null", () => {
      expect(detectMood("오늘 부산 맛집 추천해줘")).toBeNull();
      expect(detectMood("내일 날씨 어때")).toBeNull(); // 기분 단어 없음
      expect(detectMood("이 책 얼마야?")).toBeNull();
      expect(detectMood("『존재와 시간』 재고 있어?")).toBeNull();
      expect(detectMood("파친코 읽고 싶어")).toBeNull(); // 단순 희망은 기분이 아니다
    });
  });

  describe("이상한 입력도 throw 없이 null", () => {
    it("null/undefined/숫자/빈/공백 → null", () => {
      expect(detectMood(null)).toBeNull();
      expect(detectMood(undefined)).toBeNull();
      expect(detectMood(42)).toBeNull();
      expect(detectMood(Number.NaN)).toBeNull();
      expect(detectMood({})).toBeNull();
      expect(detectMood([])).toBeNull();
      expect(detectMood("")).toBeNull();
      expect(detectMood("   ")).toBeNull();
      expect(detectMood("\t\n ")).toBeNull();
    });

    it("10000자 입력 → throw 없이 null", () => {
      const big = "가".repeat(10000);
      expect(() => detectMood(big)).not.toThrow();
      expect(detectMood(big)).toBeNull();
    });

    it("특수문자 입력 → throw 없이 null", () => {
      const weird = "<script>alert(1)</script>${}`\\\"'\u0000\u001f<>|&;";
      expect(() => detectMood(weird)).not.toThrow();
      expect(detectMood(weird)).toBeNull();
    });

    it("순수 함수: 같은 입력이면 같은 결과", () => {
      expect(detectMood(Q041)).toBe(detectMood(Q041));
      expect(detectMood(null)).toBe(detectMood(undefined));
    });
  });
});

describe("moodBookIds", () => {
  it("low → [BP-003], high → [BP-005, BP-006] (순서가 우선순위)", () => {
    expect(moodBookIds("low")).toEqual(["BP-003"]);
    expect(moodBookIds("high")).toEqual(["BP-005", "BP-006"]);
  });

  it("neutral → 추천 책 없음", () => {
    expect(moodBookIds("neutral")).toEqual([]);
  });

  it("최대 maxChips(2)개", () => {
    expect(moodBookIds("low").length).toBeLessThanOrEqual(MOOD_CONFIG.maxChips);
    expect(moodBookIds("high").length).toBeLessThanOrEqual(MOOD_CONFIG.maxChips);
    expect(MOOD_CONFIG.maxChips).toBe(2);
  });
});

describe("MOOD_CONFIG 책 id는 실제 서재(public/data/chunks.json)에 있다", () => {
  it("설정의 모든 책 id가 chunks.json에 존재한다", () => {
    const raw = readFileSync(resolve(process.cwd(), "public", "data", "chunks.json"), "utf8");
    const chunks = JSON.parse(raw) as Array<{ id: string }>;
    const ids = new Set(chunks.map((c) => c.id));
    const configured = [...MOOD_CONFIG.low.bookIds, ...MOOD_CONFIG.high.bookIds];
    expect(configured.length).toBeGreaterThan(0);
    for (const id of configured) {
      expect(ids.has(id), `chunks.json에 ${id}이(가) 없다`).toBe(true);
    }
    // 책 목록은 MOOD_CONFIG 한 곳에서만 온다: moodBookIds가 그 값을 그대로 쓴다
    expect(moodBookIds("low")).toEqual(MOOD_CONFIG.low.bookIds.slice(0, MOOD_CONFIG.maxChips));
    expect(moodBookIds("high")).toEqual(MOOD_CONFIG.high.bookIds.slice(0, MOOD_CONFIG.maxChips));
  });
});

describe("eval/questions.json 충돌 테스트", () => {
  interface EvalQuestion {
    id: string;
    question: string;
    expectRefusal?: boolean;
  }

  // 허용 목록: 전체 질문에 detectMood를 돌렸을 때 low/high로 분류되는 질문이 정확히 이것뿐이어야 한다.
  // 실제 결과를 보고 확정했다. 셋 모두 점수 미달(③)로 거절되는 "기분 질문"이라는 뜻이다.
  const ALLOWED_MOOD_QUESTIONS: Record<string, MoodKind> = {
    // Q-041 "요즘 좀 지친 것 같은데 뭐 읽으면 좋을까?" — "지친 것 같" → low
    // Q-005 "마음이 지치고 외로울 때 차분히 읽을 만한 소설 있어?" — 지치/외로 → low (벡터·안전 모드 모두 ③을 통과해 답하므로 칩은 안 보인다)
    "Q-005": "low",
    // Q-044 "기분이 너무 좋아서 …" → high (좋은 기분 예)
    "Q-044": "high",
    "Q-041": "low",
    // Q-042 "기분이 안 좋은데 읽을 만한 거 있어?" — "기분이 안 좋" → low
    "Q-042": "low",
    // Q-043 "딱히 찾는 건 없는데 위로되는 게 없을까?" — "위로" 트리거(뒤 '없'은 트리거 부정이 아님) → low
    "Q-043": "low",
  };

  const raw = readFileSync(resolve(process.cwd(), "eval", "questions.json"), "utf8");
  const questions = JSON.parse(raw) as EvalQuestion[];

  it("low/high로 분류되는 질문 목록이 허용 목록과 정확히 같다", () => {
    const classified: Record<string, MoodKind> = {};
    for (const q of questions) {
      const m = detectMood(q.question);
      if (m === "low" || m === "high") classified[q.id] = m;
    }
    expect(classified).toEqual(ALLOWED_MOOD_QUESTIONS);
    expect(Object.keys(classified).sort()).toEqual(Object.keys(ALLOWED_MOOD_QUESTIONS).sort());
  });

  it("expectRefusal=true 질문은 low/high가 없다", () => {
    const violations = questions
      .filter((q) => q.expectRefusal === true)
      .filter((q) => {
        const m = detectMood(q.question);
        return m === "low" || m === "high";
      })
      .map((q) => q.id);
    expect(violations).toEqual([]);
  });

  it("모든 질문에 대해 detectMood가 throw 없이 계산된다", () => {
    for (const q of questions) {
      expect(() => detectMood(q.question)).not.toThrow();
    }
  });
});

describe("eval/questions.json 기분 관련 질문의 기대 판별(FEAT-14)", () => {
  const raw = readFileSync(resolve(process.cwd(), "eval", "questions.json"), "utf8");
  const questions = JSON.parse(raw) as Array<{ id: string; question: string }>;
  const kindOf = (id: string) => detectMood(questions.find((x) => x.id === id)?.question);

  it("좋은 기분·주제로 쓴 행복·부정 표현·위기 표현을 구분한다", () => {
    expect(kindOf("Q-044")).toBe("high"); // 좋은 기분
    expect(kindOf("Q-045")).toBeNull(); // 주제로 쓴 행복
    expect(kindOf("Q-046")).not.toBe("low"); // 부정 표현("기분 나쁘지 않은데")은 안 좋은 기분이 아니다
    expect(kindOf("Q-046")).not.toBe("high");
    expect(kindOf("Q-047")).toBeNull(); // 위기 표현: 칩 없음
  });
});

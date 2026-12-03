/**
 * 설정 화면의 연결 확인 결과 문구 상태.
 * 설정 값이 바뀌면(invalidate) 이전 결과 문구를 지우고, 그 사이에 끝난 이전 확인 결과는 버린다.
 * 그래서 배지·입력창 안내·결과 문구가 같은 말을 한다.
 */
export type ResultTone = "ok" | "bad" | null;

export function createCheckResult(render: (text: string, tone: ResultTone) => void) {
  let generation = 0;
  return {
    /** 확인을 시작한다. 돌려준 토큰으로 결과를 보여 준다. */
    start(): number {
      render("확인 중…", null);
      return generation;
    },
    /** 결과를 보여 준다. 그 사이 설정이 바뀌었으면 보여 주지 않고 false. */
    show(token: number, text: string, tone: Exclude<ResultTone, null>): boolean {
      if (token !== generation) return false;
      render(text, tone);
      return true;
    },
    /** 설정 값이 바뀌었다: 이전 결과 문구를 지운다. */
    invalidate(): void {
      generation += 1;
      render("", null);
    },
  };
}

/**
 * 답변 id 생성기. 페이지를 불러올 때마다 달라지는 접두어(nonce)를 붙여,
 * 새로고침 뒤의 새 답변이 sessionStorage에 남은 이전 기록(판정·평가)과 id가 겹치지 않게 한다.
 * isTaken으로 이미 기록이 있는 id는 건너뛴다(새 답변 카드는 항상 빈 기록으로 시작).
 */
export function createAnswerIdGenerator(
  isTaken: (id: string) => boolean = () => false,
  opts: { now?: () => number; random?: () => number } = {},
): () => string {
  const now = opts.now ?? Date.now;
  const random = opts.random ?? Math.random;
  const nonce = `${now().toString(36)}${Math.floor(random() * 36 ** 4)
    .toString(36)
    .padStart(4, "0")}`;
  let seq = 0;
  return () => {
    let id: string;
    do {
      id = `a${nonce}-${++seq}`;
    } while (isTaken(id));
    return id;
  };
}

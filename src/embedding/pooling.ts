/**
 * 순수 함수: 모델 출력(last_hidden_state)을 문장 벡터로 만든다.
 * 브라우저 임베딩 모듈과 Node 벡터 생성 스크립트가 같은 로직을 쓰도록 의존성이 없다.
 * 1) attention_mask가 1인 토큰만 평균(mean pooling)  2) L2 정규화
 * hidden: [batch, seq, dim]을 펼친 배열, mask: [batch, seq]를 펼친 배열(BigInt 가능).
 */
export function meanPoolNormalize(
  hidden: ArrayLike<number>,
  dims: readonly number[],
  mask: ArrayLike<number | bigint>,
): number[][] {
  if (dims.length !== 3) throw new Error("dims must be [batch, seq, dim]");
  const [batch, seq, dim] = dims;
  if (![batch, seq, dim].every((n) => Number.isInteger(n) && n >= 0)) throw new Error("invalid dims");
  if (hidden.length !== batch * seq * dim) throw new Error("hidden length does not match dims");
  if (mask.length !== batch * seq) throw new Error("mask length does not match dims");

  const out: number[][] = [];
  for (let b = 0; b < batch; b++) {
    const sum = new Array<number>(dim).fill(0);
    let count = 0;
    for (let t = 0; t < seq; t++) {
      if (Number(mask[b * seq + t]) !== 1) continue;
      count++;
      const base = (b * seq + t) * dim;
      for (let d = 0; d < dim; d++) sum[d] += hidden[base + d];
    }
    if (count === 0) {
      out.push(sum); // 영벡터 (토큰이 없음)
      continue;
    }
    let norm = 0;
    for (let d = 0; d < dim; d++) {
      sum[d] /= count;
      norm += sum[d] * sum[d];
    }
    norm = Math.sqrt(norm);
    out.push(norm > 0 && Number.isFinite(norm) ? sum.map((v) => v / norm) : new Array<number>(dim).fill(0));
  }
  return out;
}

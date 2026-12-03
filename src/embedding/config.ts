/** 브라우저 임베더와 벡터 파일이 맞아야 하는 값, 거절 기준을 한 곳에 둔다. */
export const EMBED_MODEL_REPO = "onnx-community/embeddinggemma-300m-ONNX";

/**
 * 거절(근거 약함) 기준: 벡터 검색 1순위의 코사인 점수가 이 값보다 낮으면 답하지 않는다.
 * 잠정값 (팀장 시험: 범위 밖 최고 0.438~0.504, 범위 안 최저 0.593). 평가 질문 세트로 재검증 예정.
 * 하이브리드 합산 점수가 아니라 코사인 점수 기준이다.
 */
export const COSINE_REFUSAL_THRESHOLD = 0.55;

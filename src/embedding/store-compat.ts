import { EMBED_MODEL_REPO } from "./config";
import { DEFAULT_DOC_PREFIX } from "./prefix";

/**
 * 벡터 파일을 앱이 쓸 수 있는지 본다. 쓸 수 있으면 "", 아니면 안전 모드 이유를 돌려준다.
 * 채팅과 첫 화면 배너가 같은 판정을 쓰도록 한 곳에 둔다.
 */
export function storeSafeReason(store: { model: string; docPrefix: string } | null | undefined): string {
  if (!store) return "벡터 파일 없음";
  if (store.model !== EMBED_MODEL_REPO) return "벡터 파일 모델 불일치";
  if (store.docPrefix !== DEFAULT_DOC_PREFIX) return "벡터 파일 접두어 불일치";
  return "";
}

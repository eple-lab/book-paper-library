export const INSECURE_KEY_WARNING =
  "주소가 http://(암호화 없음)이면 키가 그대로 전송돼요. 가능하면 https 주소를 쓰세요";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** 키가 있고 주소가 암호화 없는 http://(내 컴퓨터 제외)이면 true. 키 값은 보지 않고 있는지만 본다. */
export function shouldWarnInsecureKey(baseUrl: string, hasKey: boolean): boolean {
  if (!hasKey) return false;
  try {
    const u = new URL(baseUrl.trim());
    return u.protocol === "http:" && !LOCAL_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

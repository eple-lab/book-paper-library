/** 팝업 열기·닫기의 결정 로직(DOM 없이 시험할 수 있게 따로 둔다). */

/** 닫는 키인가. */
export function isCloseKey(key: string): boolean {
  return key === "Escape" || key === "Esc";
}

/** 바깥(배경) 클릭인가: 누른 곳이 배경 자신일 때만 닫는다. 팝업 안쪽 클릭은 닫지 않는다. */
export function isBackdropClick(target: unknown, backdrop: unknown): boolean {
  return target !== null && target !== undefined && target === backdrop;
}

/** Tab 후보 판단에 쓰는 요소의 사실들. */
export interface TabFacts {
  /** 화면에 그려지는가(getClientRects가 있는가) */
  rendered: boolean;
  /** 가장 가까운 "닫힌 details" 안에 있는가 */
  inClosedDetails: boolean;
  /** 그 닫힌 details 자신의 summary인가 */
  isOwnSummary: boolean;
}

/**
 * Tab으로 갈 수 있는 후보인가. 닫힌 details 안의 요소는 rect가 있어도 포커스가 안 되므로 뺀다.
 * 단 그 details의 summary 자체는 후보로 남긴다(열 수 있어야 하므로). 열린 details 안 요소는 후보.
 */
export function isTabCandidate(f: TabFacts): boolean {
  if (!f.rendered) return false;
  return !f.inClosedDetails || f.isOwnSummary;
}

/**
 * Tab 포커스 가두기: 팝업 안 포커스 가능한 요소가 count개일 때, 지금 위치(current, 없으면 -1)에서
 * 다음에 갈 위치. 끝에서 앞으로, 처음에서 뒤로 돌아온다. 요소가 없으면 null(팝업 자체에 둔다).
 */
export function nextFocusIndex(count: number, current: number, shift: boolean): number | null {
  if (!Number.isInteger(count) || count <= 0) return null;
  if (current < 0 || current >= count) return shift ? count - 1 : 0;
  if (shift) return current === 0 ? count - 1 : current - 1;
  return current === count - 1 ? 0 : current + 1;
}

/**
 * 팝업이 닫힌 뒤 포커스를 돌려줄 곳. 팝업에서 다른 팝업으로 넘어가도 처음 연 버튼을 기억한다.
 * 이미 열려 있으면(opener가 있으면) 그대로 두고, 없으면 지금 포커스된 요소를 쓴다.
 */
export function pickOpener<T>(current: T | null, focused: T | null): T | null {
  return current ?? focused;
}

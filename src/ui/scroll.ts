/**
 * 대화 화면 스크롤. 대화 목록은 자기 스크롤을 갖지 않고 페이지 하나로만 스크롤한다.
 * 답이 자라거나(글자·근거 태그·판정·버튼) 새 말풍선이 붙으면 맨 아래를 따라간다.
 * 사용자가 위로 올려 읽는 중이면 끌어내리지 않는다.
 */

/** 맨 아래로 볼 여유(px). 이만큼 안쪽이면 "맨 아래에 있다"로 본다. */
export const NEAR_BOTTOM_PX = 80;

export function isNearBottom(scrollY: number, viewH: number, docH: number, slack = NEAR_BOTTOM_PX): boolean {
  return scrollY + viewH >= docH - slack;
}

export interface BottomFollower {
  /** 새 질문을 보낼 때: 따라가기를 다시 켜고 맨 아래로 간다. */
  pin(): void;
  /** 내용이 자랐을 때: 따라가는 중이면 맨 아래로 간다. */
  update(): void;
}

export function createBottomFollower(target: HTMLElement, win: Window = window): BottomFollower {
  const doc = win.document.documentElement;
  let stick = true;
  let lastY = win.scrollY;
  const toBottom = () => win.scrollTo({ top: doc.scrollHeight });
  // 위로 올린 스크롤만 "읽는 중"으로 본다. 내용이 자라 아래로 밀린 것은 따라가기를 끄지 않는다.
  win.addEventListener(
    "scroll",
    () => {
      const y = win.scrollY;
      if (y < lastY) stick = isNearBottom(y, win.innerHeight, doc.scrollHeight);
      else if (isNearBottom(y, win.innerHeight, doc.scrollHeight)) stick = true;
      lastY = y;
    },
    { passive: true },
  );
  const update = () => {
    if (stick) toBottom();
  };
  // 판정·버튼처럼 답이 끝난 뒤 붙는 것도 크기 변화로 잡는다(jsdom에는 ResizeObserver가 없다).
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(update).observe(target);
  return {
    pin() {
      stick = true;
      toBottom();
    },
    update,
  };
}

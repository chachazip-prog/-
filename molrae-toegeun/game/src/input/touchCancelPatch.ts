import Phaser from 'phaser';

/**
 * BUG-030: Phaser 3.90 TouchManager는 capture일 때 touchcancel에도 무조건 preventDefault()를 부른다.
 * touchcancel은 보통 cancelable=false라서 브라우저가 'Ignored attempt to cancel a touchcancel event…' 인터벤션을
 * 콘솔 오류로 남긴다. 처리(manager.onTouchCancel = 포인터 해제·패드 뗌)는 그대로 두고, 취소 가능한 이벤트일 때만 preventDefault 한다.
 * 개발 서버(원본 패키지)와 프로덕션(phaser-custom) 모두 같은 TouchManager 클래스를 쓰므로 여기서 한 번만 고친다.
 * Phaser 버전을 올리면 TouchManager.startListeners의 touchcancel 처리가 바뀌었는지 확인할 것.
 */
interface TouchManagerLike {
  startListeners(): void;
  target: EventTarget | null;
  capture: boolean;
  enabled: boolean;
  manager: { enabled: boolean; onTouchCancel(e: TouchEvent): void } | null;
  onTouchCancel: (e: TouchEvent) => void;
}

let patched = false;

export function patchTouchCancel(): void {
  if (patched) return;
  const TM = (Phaser.Input as unknown as { Touch?: { TouchManager?: { prototype: TouchManagerLike } } }).Touch?.TouchManager;
  if (!TM) return;
  patched = true;
  const proto = TM.prototype;
  const orig = proto.startListeners;
  proto.startListeners = function (this: TouchManagerLike): void {
    orig.call(this);
    const target = this.target;
    if (!target || !this.capture) return;
    target.removeEventListener('touchcancel', this.onTouchCancel as EventListener);
    const self = this;
    this.onTouchCancel = (event: TouchEvent): void => {
      const mgr = self.manager;
      if (!event.defaultPrevented && self.enabled && mgr && mgr.enabled) {
        mgr.onTouchCancel(event);
        if (event.cancelable) event.preventDefault();
      }
    };
    target.addEventListener('touchcancel', this.onTouchCancel as EventListener, { passive: false });
  };
}

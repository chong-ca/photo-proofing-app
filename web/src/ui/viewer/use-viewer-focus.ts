import { useLayoutEffect, type KeyboardEvent, type RefObject } from 'react';

/** Đưa focus vào viewer khi mở và quay về ô ảnh khi đóng, cả với bàn phím và trình đọc màn hình. */
export function useViewerFocus(ref: RefObject<HTMLDivElement | null>, active: boolean) {
  useLayoutEffect(() => {
    if (!active || !ref.current) return;
    const previous = document.activeElement;
    ref.current.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [ref, active]);
}

export function trapViewerTab(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'Tab' || event.defaultPrevented) return;
  const viewer = event.currentTarget;
  if (!(event.target instanceof Element) || event.target.closest('[role="dialog"][aria-modal="true"]') !== viewer) return;
  const controls = Array.from(viewer.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]'))
    .filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
  const first = controls[0];
  const last = controls.at(-1);
  const current = document.activeElement;
  if (!first || !last) {
    event.preventDefault();
  } else if (event.shiftKey ? current === first || current === viewer : current === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

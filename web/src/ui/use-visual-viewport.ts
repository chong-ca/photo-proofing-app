import { useLayoutEffect, useRef } from 'react';

/** Đồng bộ khung cố định với vùng thực sự nhìn thấy, không chặn zoom trang của trình duyệt. */
export function useVisualViewport<T extends HTMLElement>(active: boolean, scope: 'viewer' | 'dialog') {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    const viewport = window.visualViewport;
    if (!active || !element || !viewport) return;
    const top = `--${scope}-top`;
    const height = `--${scope}-height`;
    const reset = () => {
      element.style.removeProperty(top);
      element.style.removeProperty(height);
    };
    const sync = () => {
      if (viewport.scale !== 1 || viewport.height <= 0) {
        reset();
        return;
      }
      element.style.setProperty(top, `${viewport.offsetTop}px`);
      element.style.setProperty(height, `${viewport.height}px`);
    };
    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
      reset();
    };
  }, [active, scope]);

  return ref;
}

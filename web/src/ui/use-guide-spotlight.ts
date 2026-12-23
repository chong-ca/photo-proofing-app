import { useLayoutEffect, useState, type RefObject } from 'react';

export function useGuideSpotlight(root: RefObject<HTMLElement | null> | null, selector: string, scroll: boolean, targetKey = selector): DOMRect | null {
  const [highlight, setHighlight] = useState<{ selector: string; targetKey: string; rect: DOMRect } | null>(null);

  useLayoutEffect(() => {
    const scope = root ? root.current : document.body;
    let target: HTMLElement | undefined;
    const locate = () => Array.from(scope?.querySelectorAll<HTMLElement>(selector) ?? [])
      .find((element) => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && box.height > 0;
      });
    let frame = 0;

    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const current = locate();
        if (current !== target) {
          if (target) observer?.unobserve(target);
          target = current;
          if (target) observer?.observe(target);
          ensureVisible();
        }
        const box = target?.getBoundingClientRect();
        if (!box || box.width === 0 || box.height === 0) {
          setHighlight(null);
          return;
        }
        const left = Math.max(4, box.left - 6);
        const top = Math.max(4, box.top - 6);
        const right = Math.min(window.innerWidth - 4, box.right + 6);
        const bottom = Math.min(window.innerHeight - 4, box.bottom + 6);
        setHighlight(right > left && bottom > top
          ? { selector, targetKey, rect: new DOMRect(left, top, right - left, bottom - top) }
          : null);
      });
    };

    const ensureVisible = () => {
      const box = target?.getBoundingClientRect();
      if (box && scroll && (box.top < 56 || box.bottom > window.innerHeight - 20)) {
        target?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
      }
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    // Nội dung có thể xuất hiện sau request hoặc đổi bố cục trên mobile.
    const mutations = typeof MutationObserver === 'undefined' ? null : new MutationObserver(measure);
    if (scope) mutations?.observe(scope, { childList: true, subtree: true });
    measure();
    const measureAfterAnimation = (event: AnimationEvent) => {
      if (target && event.target instanceof HTMLElement && event.target.contains(target)) measure();
    };
    if (root?.current) observer?.observe(root.current);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    document.addEventListener('animationend', measureAfterAnimation);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      mutations?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      document.removeEventListener('animationend', measureAfterAnimation);
    };
  }, [root, scroll, selector, targetKey]);

  return highlight?.selector === selector && highlight.targetKey === targetKey ? highlight.rect : null;
}

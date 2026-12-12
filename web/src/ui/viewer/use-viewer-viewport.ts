import { useLayoutEffect, useRef } from 'react';

export const viewerViewportClass = 'fixed inset-x-0 top-(--viewer-top,0px) h-(--viewer-height,100dvh) overflow-hidden';
export const viewerCommentsClass = 'max-h-[min(100%,max(45%,14rem))] min-h-0 flex-col rounded-t-panel bg-surface text-neutral-900 md:max-h-none md:w-96 md:rounded-none';

export function useViewerViewport(commentsOpen: boolean) {
  const viewerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const viewer = viewerRef.current;
    const viewport = window.visualViewport;
    if (!commentsOpen || !viewer || !viewport) return;

    const reset = () => {
      viewer.style.removeProperty('--viewer-top');
      viewer.style.removeProperty('--viewer-height');
    };
    // Bàn phím Safari thu vùng nhìn thấy và có thể dời nó xuống mà không đổi chiều cao layout.
    const sync = () => {
      if (viewport.scale !== 1 || viewport.height <= 0) {
        reset();
        return;
      }
      viewer.style.setProperty('--viewer-top', `${viewport.offsetTop}px`);
      viewer.style.setProperty('--viewer-height', `${viewport.height}px`);
    };

    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
      reset();
    };
  }, [commentsOpen]);

  return viewerRef;
}

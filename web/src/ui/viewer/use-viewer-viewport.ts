import { useVisualViewport } from '../use-visual-viewport';

export const viewerViewportClass = 'fixed inset-x-0 top-(--viewer-top,0px) h-(--viewer-height,100dvh) overflow-hidden';
export const viewerCommentsClass = 'max-h-[min(100%,max(45%,14rem))] min-h-0 flex-col rounded-t-panel bg-surface text-neutral-900 md:max-h-none md:w-96 md:rounded-none';

export function useViewerViewport(commentsOpen: boolean) {
  return useVisualViewport<HTMLDivElement>(commentsOpen, 'viewer');
}

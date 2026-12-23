import type { ReactNode, RefObject } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, HelpIcon, ZoomInIcon, ZoomOutIcon } from '../icons';
import { canZoomIn, type ZoomPan } from './use-zoom-pan';
import { viewerPhotoSize } from './ViewerImage';

/** Nút icon trên thanh thao tác dưới ảnh xem lớn (trang khách và trang studio dùng chung). */
export const barIcon = 'relative inline-flex h-12 w-12 items-center justify-center rounded-button transition active:scale-90';

interface ViewerTopBarProps {
  fileName: string;
  index: number;
  total: number;
  onClose: () => void;
  onGuide?: (() => void) | undefined;
  /** Bỏ trống khi ảnh đang không phóng được (đang so sánh, đang vẽ). */
  zoom?: ZoomPan | undefined;
}

export function ViewerTopBar({ fileName, index, total, onClose, onGuide, zoom }: ViewerTopBarProps) {
  return (
    <div className="flex items-center gap-1.5 pb-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] text-sm sm:gap-2 sm:pb-3">
      <button type="button" aria-label="Đóng" className="grid min-h-11 min-w-11 place-items-center rounded-button bg-white/10 p-2 transition hover:bg-white/20" onClick={onClose}>
        <CloseIcon width={18} height={18} />
      </button>
      <span className="min-w-0 truncate font-medium text-white/90">{fileName}</span>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {onGuide && (
          <button type="button" aria-label="Hướng dẫn xem ảnh" title="Hướng dẫn xem ảnh" data-viewer-guide-trigger="" className="grid min-h-11 min-w-11 place-items-center rounded-button bg-white/10 p-2 transition hover:bg-white/20" onClick={onGuide}>
            <HelpIcon width={17} height={17} />
          </button>
        )}
        {zoom && (
          <div className="flex items-center rounded-panel bg-white/10">
            <button
              type="button"
              aria-label="Thu nhỏ"
              disabled={!zoom.zoomed}
              onClick={zoom.zoomOut}
              className="rounded-button p-2 transition hover:bg-white/15 disabled:opacity-35 disabled:hover:bg-transparent"
            >
              <ZoomOutIcon width={17} height={17} />
            </button>
            <button
              type="button"
              aria-label="Về kích thước gốc"
              disabled={!zoom.zoomed}
              onClick={zoom.reset}
              className="min-w-10 text-center sm:min-w-[3.25rem] text-xs tabular-nums text-white/80 disabled:cursor-default"
            >
              {Math.round(zoom.zoom.scale * 100)}%
            </button>
            <button
              type="button"
              aria-label="Phóng to"
              disabled={!canZoomIn(zoom.zoom)}
              onClick={zoom.zoomIn}
              className="rounded-button p-2 transition hover:bg-white/15 disabled:opacity-35 disabled:hover:bg-transparent"
            >
              <ZoomInIcon width={17} height={17} />
            </button>
          </div>
        )}
        <span className="rounded-sm bg-white/10 px-2.5 py-1 text-xs tabular-nums text-white/70">
          {index + 1}/{total}
        </span>
      </div>
    </div>
  );
}

/** Lớp chứa ảnh và nét vẽ, phóng / dời theo cử chỉ. */
export function ZoomLayer({
  zoom,
  imageRef,
  width,
  height,
  children,
}: {
  zoom: ZoomPan;
  imageRef: RefObject<HTMLDivElement | null>;
  width: number;
  height: number;
  children: ReactNode;
}) {
  return (
    <div
      ref={imageRef}
      data-testid="zoom-layer"
      className={`relative min-w-0 ${zoom.smooth ? 'transition-transform duration-200 ease-out' : ''}`}
      style={{ ...viewerPhotoSize(width, height), transform: `translate(${zoom.zoom.x}px, ${zoom.zoom.y}px) scale(${zoom.zoom.scale})` }}
    >
      {children}
    </div>
  );
}

/** Trên mobile chỉ hiện mũi tên khi đang so sánh (vuốt ảnh bị dành cho thanh so sánh). */
export function ViewerNav({ prevId, nextId, onNavigate, showOnMobile = false }: { prevId?: string | undefined; nextId?: string | undefined; onNavigate: (id: string) => void; showOnMobile?: boolean }) {
  return (
    <>
      {prevId && (
        <button
          type="button"
          aria-label="Ảnh trước"
          className={`absolute left-3 top-1/2 z-10 size-11 -translate-y-1/2 place-items-center rounded-button bg-black/50 backdrop-blur transition hover:bg-black/70 sm:bg-white/10 sm:hover:bg-white/20 ${showOnMobile ? 'grid' : 'hidden sm:grid'}`}
          onClick={() => onNavigate(prevId)}
        >
          <ChevronLeftIcon />
        </button>
      )}
      {nextId && (
        <button
          type="button"
          aria-label="Ảnh sau"
          className={`absolute right-3 top-1/2 z-10 size-11 -translate-y-1/2 place-items-center rounded-button bg-black/50 backdrop-blur transition hover:bg-black/70 sm:bg-white/10 sm:hover:bg-white/20 ${showOnMobile ? 'grid' : 'hidden sm:grid'}`}
          onClick={() => onNavigate(nextId)}
        >
          <ChevronRightIcon />
        </button>
      )}
    </>
  );
}

/** Thanh icon dưới ảnh. Dồn phải: vừa tầm ngón cái tay phải khi cầm điện thoại một tay. */
export function ViewerActionBar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-end gap-1 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 sm:px-4">{children}</div>;
}

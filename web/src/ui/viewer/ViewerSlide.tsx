import { useEffect, useState, type ReactNode } from 'react';
import { viewerPhotoSize } from './ViewerImage';
import { fitPreviewUrl } from './use-viewer-photos';

interface SlidePhoto {
  id: string;
  width: number;
  height: number;
  previewUrl: string | null;
  thumbUrl: string | null;
  mobilePreviewUrl?: string | undefined;
}

interface SlideFrame {
  id: string;
  index: number;
  width: number;
  height: number;
  preview: string | null;
  thumb: string | null;
}

const SLIDE_MS = 280;

// Giữ bản ảnh cũ trong một lớp chỉ hiển thị; ảnh hiện tại vẫn dùng viewer/zoom/drawing thật.
export function ViewerSlide({ photo, index, mobile, children }: { photo: SlidePhoto; index: number; mobile: boolean; children: ReactNode }) {
  const frame: SlideFrame = { id: photo.id, index, width: photo.width, height: photo.height, preview: fitPreviewUrl(photo, mobile), thumb: photo.thumbUrl };
  const [state, setState] = useState<{ current: SlideFrame; previous: SlideFrame | null; direction: 'next' | 'prev' }>({
    current: frame, previous: null, direction: 'next',
  });
  if (state.current.id !== frame.id) {
    setState({ current: frame, previous: state.current, direction: frame.index >= state.current.index ? 'next' : 'prev' });
  } else if (state.current.index !== frame.index || state.current.preview !== frame.preview || state.current.thumb !== frame.thumb) {
    setState({ ...state, current: frame });
  }

  const currentId = state.current.id;
  const previous = state.previous;
  useEffect(() => {
    if (!previous) return;
    // AnimationEnd có thể không xảy ra (reduced motion, tab ẩn). Dọn lớp cũ chắc chắn.
    const duration = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : SLIDE_MS + 40;
    const timeout = window.setTimeout(() => setState((s) => s.current.id === currentId ? { ...s, previous: null } : s), duration);
    return () => window.clearTimeout(timeout);
  }, [currentId, previous]);

  const outgoing = state.previous;
  const backgrounds = outgoing ? [...new Set([outgoing.preview, outgoing.thumb].filter((url): url is string => Boolean(url)))].map((url) => `url(${JSON.stringify(url)})`).join(', ') : '';
  return (
    <>
      {outgoing && backgrounds && (
        <div key={`out-${outgoing.id}`} aria-hidden="true" data-viewer-slide-out={state.direction}
          className="viewer-slide-out pointer-events-none absolute inset-0 flex items-center justify-center px-2">
          <div className="bg-contain bg-center bg-no-repeat" style={{ ...viewerPhotoSize(outgoing.width, outgoing.height), backgroundImage: backgrounds }} />
        </div>
      )}
      <div key={photo.id} data-viewer-slide-in={outgoing ? state.direction : undefined}
        className={`flex min-h-0 min-w-0 w-full items-center justify-center ${outgoing ? 'viewer-slide-in' : ''}`}>
        {children}
      </div>
    </>
  );
}

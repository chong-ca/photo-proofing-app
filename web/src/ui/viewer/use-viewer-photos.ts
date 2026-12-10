import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';

const MOBILE_VIEWER_QUERY = '(width < 768px), (pointer: coarse) and (height < 768px)';

interface PhotoSources {
  thumbUrl: string | null;
  previewUrl: string | null;
  mobilePreviewUrl?: string | undefined;
}

interface ViewerPhoto extends PhotoSources {
  id: string;
  edited: PhotoSources | null;
}

export function fitPreviewUrl<T extends PhotoSources>(source: T, mobile: boolean): string | T['previewUrl'] {
  return (mobile ? source.mobilePreviewUrl : undefined) ?? source.previewUrl;
}

function mobileViewport() {
  return window.matchMedia?.(MOBILE_VIEWER_QUERY).matches ?? false;
}

function subscribeToViewport(change: () => void) {
  const query = window.matchMedia?.(MOBILE_VIEWER_QUERY);
  query?.addEventListener('change', change);
  return () => query?.removeEventListener('change', change);
}

export function useViewerPhotos<T extends ViewerPhoto>(photos: readonly T[], order: readonly string[], photoId: string) {
  const mobile = useSyncExternalStore(subscribeToViewport, mobileViewport, () => false);
  const photosById = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos]);
  const index = order.indexOf(photoId);
  const photo = photosById.get(photoId);
  const prevId = index > 0 ? order[index - 1] : undefined;
  const nextId = index >= 0 ? order[index + 1] : undefined;
  const prev = prevId ? photosById.get(prevId) : undefined;
  const next = nextId ? photosById.get(nextId) : undefined;
  const prepared = useRef(new Map<string, HTMLImageElement>());
  const last = useRef({ index, direction: 1 });

  useEffect(() => {
    const images = prepared.current;
    return () => {
      for (const image of images.values()) image.removeAttribute('src');
      images.clear();
    };
  }, []);

  useEffect(() => {
    const direction = Math.sign(index - last.current.index) || last.current.direction;
    last.current = { index, direction };
    const neighbors = direction > 0 ? [next, prev] : [prev, next];
    const sources = neighbors.flatMap((neighbor) => neighbor?.edited ? [neighbor, neighbor.edited] : neighbor ? [neighbor] : []);
    const upcoming = [...sources.map((source) => source.thumbUrl), ...sources.map((source) => fitPreviewUrl(source, mobile))];
    const keep = new Set([
      photo?.thumbUrl, photo && fitPreviewUrl(photo, mobile),
      photo?.edited?.thumbUrl, photo?.edited && fitPreviewUrl(photo.edited, mobile),
      ...upcoming,
    ]);
    const images = prepared.current;

    for (const [url, image] of images) {
      if (keep.has(url)) continue;
      image.removeAttribute('src');
      images.delete(url);
    }
    for (const url of upcoming) {
      if (!url || images.has(url)) continue;
      const image = new Image();
      image.fetchPriority = 'low';
      image.src = url;
      images.set(url, image);
      // Giữ ảnh đã giải mã quanh vị trí đang xem để chuyển qua lại nhanh.
      void image.decode?.().catch(() => undefined);
    }
  }, [index, mobile, photo, prev, next]);

  return { index, photo, prevId, nextId, mobile };
}

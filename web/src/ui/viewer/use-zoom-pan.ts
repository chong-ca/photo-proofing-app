import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { clampPan, MAX_ZOOM, MIN_ZOOM, NO_ZOOM, ZOOM_STEP, zoomAt, type Box, type Zoom } from './zoom';

interface Point {
  x: number;
  y: number;
}

type Gesture =
  | { kind: 'swipe'; start: Point; distance: number }
  | { kind: 'pan'; start: Point; from: Zoom; distance: number }
  | { kind: 'pinch'; dist: number; center: Point; from: Zoom };

export const SWIPE_PX = 60;
const TAP_SLOP = 12;

export function completedGesture(start: Point, end: Point, distance: number): 'tap' | 'swipe' | 'drag' {
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);
  if (Math.max(distance, Math.hypot(dx, dy)) <= TAP_SLOP) return 'tap';
  return dx > SWIPE_PX && dx > dy * 1.25 ? 'swipe' : 'drag';
}
// Thả tay khi gần như chưa phóng thì coi như về kích thước gốc, khỏi kẹt ở 1.02x.
const ZOOM_SNAP = 1.05;
const WHEEL_SPEED = 0.0025;

interface ZoomPanOptions {
  photoId: string;
  /** Ref do component gọi tạo và gắn vào khung ảnh / lớp ảnh, để giá trị trả về không chứa ref. */
  stageRef: RefObject<HTMLDivElement | null>;
  imageRef: RefObject<HTMLDivElement | null>;
  zoomable: boolean;
  /** Vuốt ngang để chuyển ảnh khi chưa phóng. Tắt lúc đang vẽ hay đang kéo thanh so sánh. */
  swipeable: boolean;
  /** Nhả tay sau một lần vuốt; dx là quãng kéo ngang (dương là kéo sang phải). */
  onSwipeEnd: (dx: number, e: ReactPointerEvent<HTMLDivElement>) => void;
  /** Chỉ gọi cho lần chạm không di chuyển (kể cả khi đang phóng). */
  onTap?: (e: ReactPointerEvent<HTMLDivElement>) => void;
  /** Xóa lần chạm trước khi có thao tác khác để không thả tim nhầm. */
  onGestureCancel?: () => void;
}

export interface ZoomPan {
  zoom: Zoom;
  zoomed: boolean;
  /** Bấm nút phóng thì có chuyển động mượt; kéo / pinch / cuộn chuột thì ảnh phải bám tay ngay. */
  smooth: boolean;
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
  /** Về kích thước gốc ngay, không chuyển động (ví dụ lúc bắt đầu vẽ). */
  clear: () => void;
  stageHandlers: {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => void;
    onPointerCancel: (e: ReactPointerEvent<HTMLDivElement>) => void;
    onLostPointerCapture: (e: ReactPointerEvent<HTMLDivElement>) => void;
  };
}

/** Bấm vào nút chuyển ảnh / thanh so sánh không phải là kéo ảnh hay thả tim. */
export function isControl(target: EventTarget): boolean {
  return target instanceof Element && target.closest('button, input, a') !== null;
}

/** Phóng, kéo, pinch và cuộn chuột trên ảnh xem lớn; dùng chung cho trang khách và trang studio. */
export function useZoomPan({ photoId, stageRef, imageRef, zoomable, swipeable, onSwipeEnd, onTap, onGestureCancel }: ZoomPanOptions): ZoomPan {
  const [zoomPhotoId, setZoomPhotoId] = useState(photoId);
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM);
  const [smooth, setSmooth] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const zoomed = zoom.scale > MIN_ZOOM;

  if (zoomPhotoId !== photoId) {
    setZoomPhotoId(photoId);
    setZoom(NO_ZOOM);
    setSmooth(false);
  }

  useLayoutEffect(() => {
    pointers.current.clear();
    gesture.current = null;
  }, [photoId]);

  useEffect(() => {
    // React gắn wheel dạng passive nên không chặn được trang cuộn: phải tự gắn listener.
    const stage = stageRef.current;
    if (!stage || !zoomable) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setSmooth(false);
      const focal = focalPoint(stage, e.clientX, e.clientY);
      const box = imageBox(imageRef.current);
      setZoom((z) => zoomAt(z, z.scale * Math.exp(-e.deltaY * WHEEL_SPEED), focal, box));
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [zoomable, stageRef, imageRef]);

  const zoomBy = (factor: number) => {
    setSmooth(true);
    setZoom((z) => zoomAt(z, z.scale * factor, { x: 0, y: 0 }, imageBox(imageRef.current)));
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isControl(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // Giữ sự kiện khi ngón tay rời ảnh; không bắt pointer của thanh so sánh / nút.
    if (zoomable || swipeable) e.currentTarget.setPointerCapture?.(e.pointerId);
    setSmooth(false);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...pointers.current.values()];
    if (a && b) {
      onGestureCancel?.();
      gesture.current = zoomable
        ? { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), center: midpoint(e.currentTarget, a, b), from: zoom }
        : null;
      return;
    }
    if (zoomable && zoomed) gesture.current = { kind: 'pan', start: { x: e.clientX, y: e.clientY }, from: zoom, distance: 0 };
    else if (swipeable) gesture.current = { kind: 'swipe', start: { x: e.clientX, y: e.clientY }, distance: 0 };
    else gesture.current = null;
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const box = imageBox(imageRef.current);
    if (g?.kind === 'swipe' || g?.kind === 'pan') {
      g.distance = Math.max(g.distance, Math.hypot(e.clientX - g.start.x, e.clientY - g.start.y));
    }
    if (g?.kind === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b || g.dist === 0) return;
      const center = midpoint(e.currentTarget, a, b);
      const z = zoomAt(g.from, (g.from.scale * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist, g.center, box);
      setZoom(z.scale === MIN_ZOOM ? z : clampPan({ ...z, x: z.x + center.x - g.center.x, y: z.y + center.y - g.center.y }, box));
    } else if (g?.kind === 'pan') {
      setZoom(clampPan({ ...g.from, x: g.from.x + e.clientX - g.start.x, y: g.from.y + e.clientY - g.start.y }, box));
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (g?.kind === 'pinch') {
      // Nhấc một ngón sau khi phóng: chờ nhấc nốt, không chuyển sang kéo để ảnh khỏi giật.
      if (pointers.current.size === 0) {
        gesture.current = null;
        if (zoom.scale < ZOOM_SNAP) setZoom(NO_ZOOM);
      }
      return;
    }
    gesture.current = null;
    if (g?.kind === 'pan' || g?.kind === 'swipe') {
      const result = completedGesture(g.start, { x: e.clientX, y: e.clientY }, g.distance);
      if (result === 'tap') onTap?.(e);
      else {
        onGestureCancel?.();
        if (g.kind === 'swipe' && result === 'swipe') onSwipeEnd(e.clientX - g.start.x, e);
      }
    }
  };

  const onPointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    onGestureCancel?.();
    // Một thao tác nhiều ngón bị hủy không được biến thành vuốt ở ngón còn lại.
    gesture.current = null;
  };

  return {
    zoom,
    zoomed,
    smooth,
    zoomIn: () => zoomBy(ZOOM_STEP),
    zoomOut: () => zoomBy(1 / ZOOM_STEP),
    reset: () => {
      setSmooth(true);
      setZoom(NO_ZOOM);
    },
    clear: () => setZoom(NO_ZOOM),
    stageHandlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture: onPointerCancel },
  };
}

export const canZoomIn = (z: Zoom) => z.scale < MAX_ZOOM;

/** Kích thước ảnh lúc chưa phóng (offset* bỏ qua transform). */
function imageBox(el: HTMLElement | null): Box {
  return { width: el?.offsetWidth ?? 0, height: el?.offsetHeight ?? 0 };
}

/** Toạ độ màn hình đổi sang toạ độ tính từ tâm khung ảnh, trùng gốc transform của ảnh. */
function focalPoint(stage: HTMLElement, clientX: number, clientY: number): Point {
  const r = stage.getBoundingClientRect();
  return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
}

function midpoint(stage: HTMLElement, a: Point, b: Point): Point {
  return focalPoint(stage, (a.x + b.x) / 2, (a.y + b.y) / 2);
}

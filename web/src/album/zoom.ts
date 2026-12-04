export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
export const ZOOM_STEP = 1.5;

/** Phóng ảnh: tỉ lệ và độ dời (px) tính từ tâm khung ảnh khi chưa phóng. */
export interface Zoom {
  scale: number;
  x: number;
  y: number;
}

export interface Box {
  width: number;
  height: number;
}

export const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return MIN_ZOOM;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

/** Không cho kéo ảnh trôi khỏi khung: mép ảnh phóng to luôn phủ kín khung gốc. */
export function clampPan(z: Zoom, box: Box): Zoom {
  const maxX = (box.width * (z.scale - 1)) / 2;
  const maxY = (box.height * (z.scale - 1)) / 2;
  return { scale: z.scale, x: Math.min(maxX, Math.max(-maxX, z.x)), y: Math.min(maxY, Math.max(-maxY, z.y)) };
}

/**
 * Đổi tỉ lệ mà giữ nguyên điểm `focal` (toạ độ tính từ tâm khung) dưới ngón tay / con trỏ,
 * như phóng ảnh trên điện thoại.
 */
export function zoomAt(z: Zoom, nextScale: number, focal: { x: number; y: number }, box: Box): Zoom {
  const scale = clampScale(nextScale);
  if (scale === MIN_ZOOM) return NO_ZOOM;
  const k = scale / z.scale;
  return clampPan({ scale, x: focal.x - (focal.x - z.x) * k, y: focal.y - (focal.y - z.y) * k }, box);
}

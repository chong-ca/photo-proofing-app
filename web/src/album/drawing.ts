import { DRAWING_POINTS_PER_STROKE_MAX, type Drawing } from '@trap-anh/shared';

export type Point = Drawing[number][number];

/** Đổi toạ độ con trỏ sang hệ 0..1 theo khung ảnh, để nét vẽ khớp ảnh ở mọi kích thước màn hình. */
export function toNormalized(clientX: number, clientY: number, rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>): Point {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  return {
    x: clamp01((clientX - rect.left) / rect.width),
    y: clamp01((clientY - rect.top) / rect.height),
  };
}

const MIN_STEP = 0.004;

/**
 * Thêm điểm vào nét đang vẽ; bỏ điểm quá sát điểm trước để nét dài không vượt giới hạn server.
 * Trả về chính `stroke` nếu không thêm gì (để React bỏ qua render).
 */
export function appendPoint(stroke: Point[], p: Point): Point[] {
  const last = stroke.at(-1);
  if (last && Math.hypot(p.x - last.x, p.y - last.y) < MIN_STEP) return stroke;
  if (stroke.length >= DRAWING_POINTS_PER_STROKE_MAX) return stroke;
  return [...stroke, p];
}

export function strokePath(stroke: Point[]): string {
  return stroke.map((p, i) => `${i === 0 ? 'M' : 'L'}${round(p.x)} ${round(p.y)}`).join(' ');
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function round(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}

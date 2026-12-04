import { useRef, useState } from 'react';
import { appendPoint, strokePath, toNormalized, type Point } from './drawing';

interface DrawingLayerProps {
  strokes: Point[][];
  /** Có thì cho vẽ thêm nét; không có thì chỉ hiển thị. */
  onAddStroke?: (stroke: Point[]) => void;
}

/** Lớp SVG phủ đúng khung ảnh, toạ độ 0..1 nên nét vẽ khớp ảnh ở mọi kích thước màn hình. */
export function DrawingLayer({ strokes, onAddStroke }: DrawingLayerProps) {
  const svg = useRef<SVGSVGElement>(null);
  const [current, setCurrent] = useState<Point[] | null>(null);
  const editable = onAddStroke !== undefined;

  const point = (e: React.PointerEvent): Point | null => {
    const rect = svg.current?.getBoundingClientRect();
    return rect ? toNormalized(e.clientX, e.clientY, rect) : null;
  };

  return (
    <svg
      ref={svg}
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      className={`absolute inset-0 h-full w-full ${editable ? 'cursor-crosshair touch-none' : 'pointer-events-none'}`}
      aria-hidden={!editable}
      aria-label={editable ? 'Vùng vẽ ghi chú lên ảnh' : undefined}
      role={editable ? 'img' : undefined}
      onPointerDown={
        editable
          ? (e) => {
              const p = point(e);
              if (!p) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setCurrent([p]);
            }
          : undefined
      }
      onPointerMove={
        editable
          ? (e) => {
              const p = point(e);
              if (p && current) setCurrent(appendPoint(current, p));
            }
          : undefined
      }
      onPointerUp={
        editable
          ? () => {
              // Chạm một điểm cũng thành nét (chấm), để đánh dấu chỗ nhỏ trên ảnh.
              if (current) onAddStroke(current.length === 1 ? [...current, ...current] : current);
              setCurrent(null);
            }
          : undefined
      }
      onPointerCancel={() => setCurrent(null)}
    >
      {[...strokes, ...(current ? [current] : [])].map((s, i) => (
        <path
          key={i}
          d={strokePath(s)}
          fill="none"
          stroke="#f43f5e"
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

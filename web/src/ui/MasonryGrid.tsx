import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { columnCount, layoutMasonry, type Sized } from './masonry';

interface MasonryGridProps<T extends Sized> {
  items: readonly T[];
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  /** Bề rộng cột mong muốn (px); số cột tự tính theo khung. */
  columnWidth: number;
  gap: number;
  itemClassName?: string;
  className?: string;
}

/**
 * Lưới masonry đặt ô bằng vị trí tuyệt đối nên DOM vẫn theo đúng thứ tự ảnh:
 * Tab, trình đọc màn hình và lightbox đi lần lượt như thứ tự hiển thị.
 */
export function MasonryGrid<T extends Sized>({
  items,
  getKey,
  renderItem,
  columnWidth,
  gap,
  itemClassName = '',
  className = '',
}: MasonryGridProps<T>) {
  const ref = useRef<HTMLUListElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { tiles, height } = layoutMasonry(items, width, columnCount(width, columnWidth, gap), gap);

  // Padding nằm ở khung ngoài: ô đặt tuyệt đối tính từ mép padding nên ul không được có padding.
  return (
    <div className={className}>
      <ul ref={ref} className="relative" style={{ height }}>
        {items.map((item, i) => {
          const t = tiles[i];
          return (
            <li
              key={getKey(item)}
              className={`absolute ${itemClassName}`}
              style={t ? { left: t.left, top: t.top, width: t.width, height: t.height } : undefined}
            >
              {renderItem(item)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

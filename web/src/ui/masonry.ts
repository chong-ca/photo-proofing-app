export interface Sized {
  width: number;
  height: number;
}

export interface Tile {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Panorama hay ảnh dọc quá dài sẽ chiếm cả màn hình: giới hạn tỉ lệ ô, phần dư được cắt bằng object-cover.
export const MIN_RATIO = 1 / 3;
export const MAX_RATIO = 2.5;
export const MIN_COLUMNS = 2;

/** Tỉ lệ cao/rộng của ô. Ảnh thiếu kích thước (0 hoặc âm) coi như ảnh vuông. */
export function tileRatio({ width, height }: Sized): number {
  if (!(width > 0) || !(height > 0)) return 1;
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, height / width));
}

export function columnCount(containerWidth: number, targetColumnWidth: number, gap: number): number {
  if (!(containerWidth > 0)) return MIN_COLUMNS;
  return Math.max(MIN_COLUMNS, Math.floor((containerWidth + gap) / (targetColumnWidth + gap)));
}

/** Lưới ảnh của khách: ảnh to kiểu Instagram/Pinterest, tối đa 4 cột kể cả màn lớn. */
export function galleryColumns(containerWidth: number): number {
  if (containerWidth >= 1000) return 4;
  if (containerWidth >= 620) return 3;
  return 2;
}

/**
 * Xếp ảnh vào cột đang thấp nhất, theo đúng thứ tự đầu vào.
 * Nhờ vậy mắt đọc trái→phải vẫn gần đúng thứ tự giờ chụp, khác CSS `columns` (đọc hết cột này mới sang cột kia).
 */
export function layoutMasonry(
  items: readonly Sized[],
  containerWidth: number,
  columns: number,
  gap: number,
): { tiles: Tile[]; height: number } {
  const cols = Math.max(1, Math.floor(columns));
  const colWidth = Math.max(0, (containerWidth - gap * (cols - 1)) / cols);
  const heights = new Array<number>(cols).fill(0);
  const tiles = items.map((item) => {
    let col = 0;
    for (let c = 1; c < cols; c++) if ((heights[c] ?? 0) < (heights[col] ?? 0)) col = c;
    const top = heights[col] ?? 0;
    const height = colWidth * tileRatio(item);
    heights[col] = top + height + gap;
    return { left: col * (colWidth + gap), top, width: colWidth, height };
  });
  const tallest = Math.max(0, ...heights);
  return { tiles, height: items.length === 0 ? 0 : tallest - gap };
}

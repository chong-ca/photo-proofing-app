import { describe, expect, it } from 'vitest';
import { columnCount, galleryColumns, layoutMasonry, MAX_RATIO, MIN_COLUMNS, MIN_RATIO, tileRatio } from './masonry';

const landscape = { width: 300, height: 200 };
const portrait = { width: 200, height: 300 };
const square = { width: 500, height: 500 };

describe('tileRatio', () => {
  it('giữ đúng tỉ lệ ảnh ngang, dọc, vuông', () => {
    expect(tileRatio(landscape)).toBeCloseTo(2 / 3);
    expect(tileRatio(portrait)).toBeCloseTo(1.5);
    expect(tileRatio(square)).toBe(1);
  });

  it.each([
    [{ width: 0, height: 400 }],
    [{ width: 400, height: 0 }],
    [{ width: -1, height: 400 }],
    [{ width: Number.NaN, height: 400 }],
  ])('ảnh thiếu kích thước %o coi như vuông', (size) => {
    expect(tileRatio(size)).toBe(1);
  });

  it('giới hạn panorama và ảnh dọc quá dài', () => {
    expect(tileRatio({ width: 6000, height: 1000 })).toBe(MIN_RATIO);
    expect(tileRatio({ width: 1000, height: 9000 })).toBe(MAX_RATIO);
  });
});

describe('columnCount', () => {
  it('chia theo bề rộng mong muốn của cột', () => {
    expect(columnCount(1200, 280, 8)).toBe(4);
    expect(columnCount(1500, 280, 8)).toBe(5);
  });

  it('màn hẹp hoặc chưa đo được bề rộng vẫn có ít nhất 2 cột', () => {
    expect(columnCount(360, 280, 8)).toBe(MIN_COLUMNS);
    expect(columnCount(0, 280, 8)).toBe(MIN_COLUMNS);
  });
});

describe('galleryColumns', () => {
  it.each([
    [0, 2],
    [375, 2],
    [619, 2],
    [620, 3],
    [999, 3],
    [1000, 4],
    [1568, 4],
    [3000, 4],
  ])('khung rộng %ipx → %i cột', (width, cols) => {
    expect(galleryColumns(width)).toBe(cols);
  });
});

describe('layoutMasonry', () => {
  it('không có ảnh thì cao 0', () => {
    expect(layoutMasonry([], 800, 3, 8)).toEqual({ tiles: [], height: 0 });
  });

  it('một cột: xếp chồng theo thứ tự, cách nhau đúng gap', () => {
    const { tiles, height } = layoutMasonry([square, landscape], 100, 1, 10);
    expect(tiles[0]).toEqual({ left: 0, top: 0, width: 100, height: 100 });
    expect(tiles[1]).toMatchObject({ left: 0, top: 110, width: 100 });
    expect(tiles[1]?.height).toBeCloseTo(66.67, 1);
    expect(height).toBeCloseTo(176.67, 1);
  });

  it('ảnh tiếp theo vào cột đang thấp nhất, giữ nguyên thứ tự đầu vào', () => {
    // 2 cột rộng 100: dọc (150) | ngang (66.7) → ảnh thứ 3 vào cột phải vì đang thấp hơn.
    const { tiles } = layoutMasonry([portrait, landscape, square], 210, 2, 10);
    expect(tiles.map((t) => [t.left, Math.round(t.top)])).toEqual([
      [0, 0],
      [110, 0],
      [110, 77],
    ]);
  });

  it('cột bằng chiều cao thì ưu tiên cột bên trái', () => {
    const { tiles } = layoutMasonry([square, square, square], 320, 3, 10);
    expect(tiles.map((t) => t.left)).toEqual([0, 110, 220]);
    const next = layoutMasonry([square, square, square, square], 320, 3, 10).tiles[3];
    expect(next).toMatchObject({ left: 0, top: 110 });
  });

  it('khung chưa đo được bề rộng thì ô rộng 0, không ra số âm', () => {
    const { tiles, height } = layoutMasonry([square, portrait], 0, 2, 8);
    for (const t of tiles) expect(t.width).toBe(0);
    expect(height).toBe(0);
  });
});

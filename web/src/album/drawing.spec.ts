import { describe, expect, it } from 'vitest';
import { DRAWING_POINTS_PER_STROKE_MAX } from '@trap-anh/shared';
import { appendPoint, strokePath, toNormalized } from './drawing';

const rect = { left: 100, top: 50, width: 400, height: 200 };

describe('toNormalized', () => {
  it('đổi toạ độ màn hình sang 0..1 theo khung ảnh', () => {
    expect(toNormalized(300, 150, rect)).toEqual({ x: 0.5, y: 0.5 });
    expect(toNormalized(100, 50, rect)).toEqual({ x: 0, y: 0 });
  });

  it('kéo ra ngoài ảnh thì kẹp vào mép', () => {
    expect(toNormalized(0, 999, rect)).toEqual({ x: 0, y: 1 });
  });

  it('khung ảnh chưa có kích thước thì không chia cho 0', () => {
    expect(toNormalized(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
  });
});

describe('appendPoint', () => {
  it('bỏ điểm quá sát điểm trước, giữ nguyên tham chiếu', () => {
    const s = [{ x: 0.5, y: 0.5 }];
    expect(appendPoint(s, { x: 0.501, y: 0.5 })).toBe(s);
    expect(appendPoint(s, { x: 0.6, y: 0.5 })).toHaveLength(2);
  });

  it('không vượt số điểm tối đa server cho phép', () => {
    let s = [{ x: 0, y: 0 }];
    for (let i = 1; i < DRAWING_POINTS_PER_STROKE_MAX + 50; i++) s = appendPoint(s, { x: (i % 2) * 0.5, y: 0 });
    expect(s).toHaveLength(DRAWING_POINTS_PER_STROKE_MAX);
  });
});

describe('strokePath', () => {
  it('tạo path SVG trong hệ 0..1', () => {
    expect(strokePath([{ x: 0, y: 0 }, { x: 0.12345, y: 1 }])).toBe('M0 0 L0.1235 1');
  });
});

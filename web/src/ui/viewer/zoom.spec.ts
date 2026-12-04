import { describe, expect, it } from 'vitest';
import { clampPan, clampScale, MAX_ZOOM, NO_ZOOM, zoomAt } from './zoom';

const box = { width: 400, height: 300 };
const center = { x: 0, y: 0 };

describe('clampScale', () => {
  it.each([
    [0.5, 1],
    [1, 1],
    [2.5, 2.5],
    [9, MAX_ZOOM],
    [Number.NaN, 1],
    [Number.POSITIVE_INFINITY, 1],
  ])('%f → %f', (input, expected) => {
    expect(clampScale(input)).toBe(expected);
  });
});

describe('zoomAt', () => {
  it('phóng ở tâm: không dời ảnh', () => {
    expect(zoomAt(NO_ZOOM, 2, center, box)).toEqual({ scale: 2, x: 0, y: 0 });
  });

  it('phóng ở góc: điểm dưới con trỏ giữ nguyên vị trí', () => {
    const focal = { x: 100, y: -50 };
    const z = zoomAt(NO_ZOOM, 2, focal, box);
    // Điểm ảnh u dưới con trỏ: trước (focal - 0) / 1, sau (focal - z.x) / z.scale — phải bằng nhau.
    expect((focal.x - z.x) / z.scale).toBeCloseTo(focal.x);
    expect((focal.y - z.y) / z.scale).toBeCloseTo(focal.y);
  });

  it('không vượt quá 4x', () => {
    expect(zoomAt({ scale: 3, x: 0, y: 0 }, 10, center, box).scale).toBe(MAX_ZOOM);
  });

  it('thu về 1x hoặc nhỏ hơn thì bỏ hẳn độ dời', () => {
    expect(zoomAt({ scale: 3, x: 120, y: -80 }, 0.8, center, box)).toEqual(NO_ZOOM);
  });
});

describe('clampPan', () => {
  it('kéo quá mép thì dừng ở mép', () => {
    expect(clampPan({ scale: 2, x: 999, y: -999 }, box)).toEqual({ scale: 2, x: 200, y: -150 });
  });

  it('ở 1x không dời được', () => {
    expect(clampPan({ scale: 1, x: 50, y: 50 }, box)).toEqual({ scale: 1, x: 0, y: 0 });
  });
});

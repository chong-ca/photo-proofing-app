import { describe, expect, it } from 'vitest';
import { completedGesture } from './use-zoom-pan';

describe('phân biệt chạm, kéo và vuốt trong viewer', () => {
  const start = { x: 100, y: 100 };
  it.each([
    [103, 105, 5, 'tap'],
    [25, 105, 75, 'swipe'],
    [180, 110, 80, 'swipe'],
    [180, 200, 128, 'drag'],
    [90, 180, 80, 'drag'],
    [105, 100, 85, 'drag'], // kéo đi rồi về vị trí cũ không phải chạm
    [135, 100, 35, 'drag'],
  ] as const)('đến (%i, %i), đi xa %i → %s', (x, y, distance, expected) => {
    expect(completedGesture(start, { x, y }, distance)).toBe(expected);
  });
});

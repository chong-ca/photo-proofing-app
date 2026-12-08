import { describe, expect, it } from 'vitest';
import { formatBytes, formatCount, formatDate, formatVnd } from './format';

describe('formatVnd', () => {
  it('tách nhóm nghìn theo ngôn ngữ, không có phần lẻ', () => {
    expect(formatVnd(399_000)).toBe('399.000 ₫');
    expect(formatVnd(399_000, 'en')).toBe('399,000 ₫');
    expect(formatVnd(0)).toBe('0 ₫');
    expect(formatVnd(2_147_483_647)).toBe('2.147.483.647 ₫');
  });
});

describe('formatBytes', () => {
  it('chọn đơn vị vừa với độ lớn', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1.023 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(formatBytes(5 * 1024 ** 3)).toBe('5 GB');
    expect(formatBytes(250 * 1024 ** 2)).toBe('250 MB');
  });

  it('không vượt quá đơn vị lớn nhất và không hiện số âm', () => {
    expect(formatBytes(3 * 1024 ** 5)).toBe('3.072 TB');
    expect(formatBytes(-5)).toBe('0 B');
  });
});

describe('formatCount / formatDate', () => {
  it('số đếm tách nhóm nghìn kiểu Việt', () => {
    expect(formatCount(1234)).toBe('1.234');
  });

  it('ngày tính theo giờ Việt Nam, không theo múi giờ máy', () => {
    // 17:00 UTC ngày 31/12 đã là 00:00 ngày 01/01 ở Việt Nam.
    expect(formatDate('2026-12-31T17:00:00.000Z')).toBe('01/01/2027');
    expect(formatDate('2026-12-31T16:59:59.999Z')).toBe('31/12/2026');
  });
});

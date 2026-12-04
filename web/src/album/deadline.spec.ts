import { describe, expect, it } from 'vitest';
import { formatDateTime, remainingUntil, timeAgo } from './deadline';

const deadline = '2026-12-10T12:00:00Z';
const at = (offsetMs: number) => Date.parse(deadline) - offsetMs;
const M = 60_000;
const H = 60 * M;
const D = 24 * H;

describe('remainingUntil', () => {
  it.each([
    [3 * D + 5 * H, 'Còn 3 ngày 5 giờ để chọn ảnh', false],
    [2 * D, 'Còn 2 ngày để chọn ảnh', false],
    [D, 'Còn 1 ngày để chọn ảnh', false],
    [D - 1, 'Còn 23 giờ 59 phút để chọn ảnh', true],
    [5 * H + 7 * M, 'Còn 5 giờ 7 phút để chọn ảnh', true],
    [42 * M, 'Còn 42 phút để chọn ảnh', true],
    [10_000, 'Còn 1 phút để chọn ảnh', true],
  ])('còn %i ms → %s', (left, label, urgent) => {
    expect(remainingUntil(deadline, at(left))).toEqual({ passed: false, urgent, label });
  });

  it('đúng mốc hạn và sau hạn là đã hết hạn', () => {
    expect(remainingUntil(deadline, at(0)).passed).toBe(true);
    expect(remainingUntil(deadline, at(-D)).passed).toBe(true);
  });
});

describe('formatDateTime', () => {
  it('hiển thị theo giờ Việt Nam bất kể múi giờ máy', () => {
    expect(formatDateTime('2026-12-10T17:30:00Z')).toMatch(/00:30.*11\/12\/2026/);
  });
});

describe('timeAgo', () => {
  const at = Date.parse('2026-12-10T12:00:00Z');
  const ago = (ms: number) => new Date(at - ms).toISOString();
  it.each([
    [0, 'Vừa xong'],
    [59_999, 'Vừa xong'],
    [M, '1 phút'],
    [59 * M, '59 phút'],
    [H, '1 giờ'],
    [D - 1, '23 giờ'],
    [D, '1 ngày'],
    [7 * D - 1, '6 ngày'],
  ])('%i ms trước → %s', (ms, label) => {
    expect(timeAgo(ago(ms), at)).toBe(label);
  });

  it('quá 1 tuần thì hiện ngày tháng theo giờ VN', () => {
    expect(timeAgo('2026-11-30T20:00:00Z', at)).toBe('01/12');
  });

  it('đồng hồ máy lệch (thời gian trong tương lai) vẫn là Vừa xong', () => {
    expect(timeAgo(ago(-5 * M), at)).toBe('Vừa xong');
  });

  it('chuỗi ngày hỏng thì trả rỗng', () => {
    expect(timeAgo('khong-phai-ngay', at)).toBe('');
  });
});

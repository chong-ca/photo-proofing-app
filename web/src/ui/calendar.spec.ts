import { describe, expect, it } from 'vitest';
import { compareDates, formatVnDate, monthGrid, sameDate } from './calendar';

const days = (weeks: ReturnType<typeof monthGrid>) => weeks.map((w) => w.map((c) => c?.day ?? 0));

describe('monthGrid', () => {
  it('tháng bắt đầu vào Chủ nhật: 6 ô trống ở đầu (tuần bắt đầu Thứ Hai)', () => {
    // 01/11/2026 là Chủ nhật.
    const weeks = monthGrid(2026, 11);
    expect(days(weeks)[0]).toEqual([0, 0, 0, 0, 0, 0, 1]);
    expect(weeks).toHaveLength(6);
    expect(days(weeks)[5]).toEqual([30, 0, 0, 0, 0, 0, 0]);
  });

  it('tháng bắt đầu vào Thứ Hai không có ô trống ở đầu', () => {
    // 01/02/2027 là Thứ Hai, tháng 2 năm thường 28 ngày: đúng 4 tuần.
    const weeks = monthGrid(2027, 2);
    expect(days(weeks)[0]?.[0]).toBe(1);
    expect(weeks).toHaveLength(4);
  });

  it('tháng 2 năm nhuận có ngày 29', () => {
    const all = monthGrid(2028, 2).flat().filter((c) => c !== null);
    expect(all).toHaveLength(29);
    expect(all.at(-1)).toEqual({ year: 2028, month: 2, day: 29 });
  });

  it('mọi tuần đủ 7 ô', () => {
    for (let m = 1; m <= 12; m++) expect(monthGrid(2026, m).every((w) => w.length === 7)).toBe(true);
  });
});

describe('compareDates / sameDate', () => {
  it('so theo năm, rồi tháng, rồi ngày', () => {
    expect(compareDates({ year: 2026, month: 12, day: 31 }, { year: 2027, month: 1, day: 1 })).toBeLessThan(0);
    expect(compareDates({ year: 2026, month: 3, day: 2 }, { year: 2026, month: 2, day: 28 })).toBeGreaterThan(0);
    expect(sameDate({ year: 2026, month: 1, day: 1 }, { year: 2026, month: 1, day: 1 })).toBe(true);
    expect(sameDate(null, { year: 2026, month: 1, day: 1 })).toBe(false);
  });
});

describe('formatVnDate', () => {
  it('theo ngày ở VN, không theo giờ máy', () => {
    expect(formatVnDate('2026-12-05T16:59:59.999Z')).toBe('05/12/2026');
    expect(formatVnDate('2026-12-05T17:00:00.000Z')).toBe('06/12/2026');
    expect(formatVnDate(null)).toBe('');
  });
});

import { describe, expect, it } from 'vitest';
import { addMonths, albumCodePrefix, daysInMonth, defaultStorageExpiry, endOfVnDay, nextAlbumCode, vnDate } from './album-dates.js';

describe('vnDate', () => {
  it('lấy ngày theo giờ VN: 17:00Z đã là ngày hôm sau ở VN', () => {
    expect(vnDate(new Date('2026-12-04T16:59:59Z'))).toEqual({ year: 2026, month: 12, day: 4 });
    expect(vnDate(new Date('2026-12-04T17:00:00Z'))).toEqual({ year: 2026, month: 12, day: 5 });
  });
});

describe('daysInMonth', () => {
  it('tháng 2 năm nhuận và năm thường', () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2027, 2)).toBe(28);
    expect(daysInMonth(2026, 12)).toBe(31);
  });
});

describe('addMonths', () => {
  it('cộng qua năm mới', () => {
    expect(addMonths({ year: 2026, month: 12, day: 5 }, 6)).toEqual({ year: 2027, month: 6, day: 5 });
  });

  it('ngày cuối tháng dồn về cuối tháng đích', () => {
    expect(addMonths({ year: 2026, month: 8, day: 31 }, 6)).toEqual({ year: 2027, month: 2, day: 28 });
    expect(addMonths({ year: 2027, month: 8, day: 31 }, 6)).toEqual({ year: 2028, month: 2, day: 29 });
  });

  it('cộng số âm', () => {
    expect(addMonths({ year: 2026, month: 1, day: 15 }, -1)).toEqual({ year: 2025, month: 12, day: 15 });
  });
});

describe('endOfVnDay / defaultStorageExpiry', () => {
  it('hết ngày giờ VN là 16:59:59.999Z', () => {
    expect(endOfVnDay({ year: 2026, month: 12, day: 5 }).toISOString()).toBe('2026-12-05T16:59:59.999Z');
  });

  it('mặc định hạn lưu trữ = hết ngày tạo (giờ VN) + 6 tháng', () => {
    expect(defaultStorageExpiry(new Date('2026-12-05T03:00:00Z')).toISOString()).toBe('2027-06-05T16:59:59.999Z');
    // 20:00Z ngày 04 đã là sáng 05 ở VN.
    expect(defaultStorageExpiry(new Date('2026-12-04T20:00:00Z')).toISOString()).toBe('2027-06-05T16:59:59.999Z');
  });
});

describe('nextAlbumCode', () => {
  const at = new Date('2026-12-05T03:00:00Z');

  it('prefix YYMMDD theo giờ VN', () => {
    expect(albumCodePrefix(at)).toBe('261205-');
    expect(albumCodePrefix(new Date('2026-12-31T17:30:00Z'))).toBe('270101-');
  });

  it('album đầu tiên trong ngày là -001', () => {
    expect(nextAlbumCode(at, [])).toBe('261205-001');
    expect(nextAlbumCode(at, ['261204-007'])).toBe('261205-001');
  });

  it('lấy số lớn nhất + 1, kể cả khi có lỗ hổng', () => {
    expect(nextAlbumCode(at, ['261205-001', '261205-005', '261205-002'])).toBe('261205-006');
  });

  it('bỏ qua mã studio tự sửa không đúng dạng', () => {
    expect(nextAlbumCode(at, ['261205-abc', '261205-003-CUOI', 'DH CD TRANG', '261205-'])).toBe('261205-001');
  });

  it('vượt 999 vẫn tăng tiếp', () => {
    expect(nextAlbumCode(at, ['261205-999'])).toBe('261205-1000');
  });
});

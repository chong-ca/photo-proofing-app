import { describe, expect, it } from 'vitest';
import { parseExifDateTime } from './exif-time.js';

describe('parseExifDateTime', () => {
  it('không có offset thì hiểu là giờ Việt Nam (+07:00)', () => {
    expect(parseExifDateTime('2026:11:25 08:00:00', undefined)?.toISOString()).toBe('2026-11-25T01:00:00.000Z');
  });

  it('dùng OffsetTimeOriginal khi có', () => {
    expect(parseExifDateTime('2026:11:25 08:00:00', '+09:00')?.toISOString()).toBe('2026-11-24T23:00:00.000Z');
  });

  it('offset sai định dạng thì quay về +07:00', () => {
    expect(parseExifDateTime('2026:11:25 08:00:00', 'GMT+9')?.toISOString()).toBe('2026-11-25T01:00:00.000Z');
  });

  it.each([
    ['máy chưa chỉnh đồng hồ', '0000:00:00 00:00:00'],
    ['năm 1970', '1970:01:01 00:00:00'],
    ['tháng 13', '2026:13:01 10:00:00'],
    ['chuỗi rác', 'không phải ngày'],
    ['chuỗi rỗng', ''],
  ])('%s thì trả null', (_, value) => {
    expect(parseExifDateTime(value, undefined)).toBeNull();
  });

  it('giá trị không phải chuỗi thì trả null', () => {
    expect(parseExifDateTime(new Date(), undefined)).toBeNull();
    expect(parseExifDateTime(undefined, undefined)).toBeNull();
  });
});

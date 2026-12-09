// Ngày tháng theo giờ Việt Nam (UTC+7, không có giờ mùa hè), dùng chung cho form web và mặc định ở server
// để "hôm nay", hạn cuối ngày và mã album ra cùng một kết quả dù máy chạy ở múi giờ nào.
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export const STORAGE_DEFAULT_MONTHS = 6;
export const STORAGE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const STORAGE_NOTICE_MS = 7 * 24 * 60 * 60 * 1000;

/** month: 1–12. */
export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

export function vnDate(at: Date): CalendarDate {
  const shifted = new Date(at.getTime() + VN_OFFSET_MS);
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 31/08 + 6 tháng = 28/02 (hoặc 29/02 năm nhuận): dồn về ngày cuối tháng thay vì tràn sang tháng sau. */
export function addMonths(date: CalendarDate, months: number): CalendarDate {
  const index = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

/** Hạn tính hết ngày: 23:59:59.999 giờ VN. */
export function endOfVnDay(date: CalendarDate): Date {
  return new Date(Date.UTC(date.year, date.month - 1, date.day, 23, 59, 59, 999) - VN_OFFSET_MS);
}

export function defaultStorageExpiry(createdAt: Date): Date {
  return endOfVnDay(addMonths(vnDate(createdAt), STORAGE_DEFAULT_MONTHS));
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** "YYMMDD-": phần đầu của mã album tự sinh trong ngày. */
export function albumCodePrefix(at: Date): string {
  const d = vnDate(at);
  return `${pad(d.year % 100)}${pad(d.month)}${pad(d.day)}-`;
}

/**
 * Mã kế tiếp trong ngày: lấy số lớn nhất đã dùng + 1. Mã studio tự sửa không đúng dạng
 * "YYMMDD-<số>" thì bỏ qua, không làm hỏng dãy số.
 */
export function nextAlbumCode(at: Date, existingCodes: readonly string[]): string {
  const prefix = albumCodePrefix(at);
  let max = 0;
  for (const code of existingCodes) {
    if (!code.startsWith(prefix)) continue;
    const rest = code.slice(prefix.length);
    if (/^\d+$/.test(rest)) max = Math.max(max, Number(rest));
  }
  return `${prefix}${pad(max + 1, 3)}`;
}

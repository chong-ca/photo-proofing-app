import { daysInMonth, vnDate, type CalendarDate } from '@proofing/shared';

/** Thứ Hai đứng đầu tuần như lịch Việt Nam. */
export const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

/**
 * Ô lịch của một tháng, chia theo tuần (7 ô); ô ngoài tháng là null để giữ đúng cột thứ.
 * month: 1–12.
 */
export function monthGrid(year: number, month: number): (CalendarDate | null)[][] {
  // getUTCDay: 0 = Chủ nhật. Đổi về 0 = Thứ Hai.
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (CalendarDate | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= daysInMonth(year, month); day++) cells.push({ year, month, day });
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (CalendarDate | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function compareDates(a: CalendarDate, b: CalendarDate): number {
  return a.year - b.year || a.month - b.month || a.day - b.day;
}

export function sameDate(a: CalendarDate | null, b: CalendarDate | null): boolean {
  return a !== null && b !== null && compareDates(a, b) === 0;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO → "dd/mm/yyyy" theo ngày ở VN; null → "". */
export function formatVnDate(iso: string | null): string {
  if (!iso) return '';
  const d = vnDate(new Date(iso));
  return `${pad(d.day)}/${pad(d.month)}/${d.year}`;
}

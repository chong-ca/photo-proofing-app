export interface Remaining {
  /** Đã qua hạn (đúng mốc hạn cũng tính là qua, khớp server). */
  passed: boolean;
  /** Còn dưới 24 giờ: hiện cảnh báo. */
  urgent: boolean;
  label: string;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function remainingUntil(deadline: string, now: number): Remaining {
  const ms = Date.parse(deadline) - now;
  if (ms <= 0) return { passed: true, urgent: false, label: 'Đã hết hạn chọn ảnh' };
  const days = Math.floor(ms / DAY);
  const hours = Math.floor((ms % DAY) / HOUR);
  const minutes = Math.max(1, Math.ceil((ms % HOUR) / MINUTE));
  let label: string;
  if (days > 0) label = hours > 0 ? `${days} ngày ${hours} giờ` : `${days} ngày`;
  else if (hours > 0) label = `${hours} giờ ${Math.floor((ms % HOUR) / MINUTE)} phút`;
  else label = `${minutes} phút`;
  return { passed: false, urgent: ms < DAY, label: `Còn ${label} để chọn ảnh` };
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(iso));
}

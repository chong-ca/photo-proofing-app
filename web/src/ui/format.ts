const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** Giá lưu bằng số nguyên đồng nên chỉ cần tách nhóm nghìn, không có phần lẻ. */
export function formatVnd(amount: number, locale: 'vi' | 'en' = 'vi'): string {
  return `${new Intl.NumberFormat(locale === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 0 }).format(amount)} ₫`;
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat('vi-VN').format(n);
}

export function formatBytes(bytes: number): string {
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits }).format(value)} ${UNITS[unit] ?? 'B'}`;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(iso),
  );
}

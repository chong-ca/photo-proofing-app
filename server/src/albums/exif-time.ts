// EXIF lưu giờ chụp dạng "YYYY:MM:DD HH:mm:ss" không kèm múi giờ. Nếu để thư viện tự
// chuyển thì kết quả phụ thuộc múi giờ của server; ở đây parse tay với offset rõ ràng.
const DEFAULT_OFFSET = '+07:00';
const EXIF_DATETIME = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;
const OFFSET = /^[+-]\d{2}:\d{2}$/;

export function parseExifDateTime(value: unknown, offset: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const m = EXIF_DATETIME.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const tz = typeof offset === 'string' && OFFSET.test(offset.trim()) ? offset.trim() : DEFAULT_OFFSET;
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${tz}`);
  if (Number.isNaN(date.getTime())) return null;
  // Máy ảnh chưa chỉnh đồng hồ hay ghi 0000:00:00 hoặc năm 1970: coi như không có giờ chụp.
  if (date.getUTCFullYear() < 1990) return null;
  return date;
}

import type { PublicAlbum } from '@trap-anh/shared';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { DownloadIcon, PhoneIcon } from '../ui/icons';
import { formatDateTime } from './deadline';

const REMINDER_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;
export const downloadReminderKey = (token: string) => `trap-anh:album:download-reminder:${token}`;

export function shouldShowDownloadReminder(token: string): boolean {
  try {
    const dismissedAt = Number(localStorage.getItem(downloadReminderKey(token)));
    return !dismissedAt || Date.now() - dismissedAt >= REMINDER_INTERVAL_MS;
  } catch {
    return true;
  }
}

export function rememberDownloadReminder(token: string): void {
  try {
    localStorage.setItem(downloadReminderKey(token), String(Date.now()));
  } catch {
    // Khách vẫn đóng được lời nhắc trong lượt xem hiện tại.
  }
}

export function AlbumDownloadReminder({ album, open, onClose, onDownload }: {
  album: PublicAlbum;
  open: boolean;
  onClose: () => void;
  onDownload: () => void;
}) {
  const { selectionOpen, storageExpiresAt, studio } = album;
  return (
    <Dialog open={open} title="Nhắc tải ảnh về lưu" onClose={onClose} showClose>
      <p className="text-sm leading-relaxed text-neutral-700">
        {selectionOpen && 'Anh chị có thể chọn ảnh ngay trong album. '}
        {storageExpiresAt ? (
          <>
            Vui lòng tải ảnh về máy trước <time dateTime={storageExpiresAt} className="font-semibold text-neutral-900">
              {formatDateTime(storageExpiresAt)}
            </time>. Sau thời điểm này, link album sẽ hết hạn.
          </>
        ) : 'Vui lòng tải ảnh về máy để lưu giữ nhé.'}
      </p>
      {studio.phone && (
        <a className={`${btn.ghost} mt-2 px-0`} href={`tel:${studio.phone.replace(/[^\d+]/g, '')}`}>
          <PhoneIcon width={16} height={16} /> Gọi {studio.phone}
        </a>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2 max-[359px]:grid-cols-1">
        <button type="button" className={btn.secondary} onClick={onClose} data-dialog-autofocus>Đã hiểu</button>
        <button type="button" className={btn.primary} onClick={onDownload}>
          <DownloadIcon width={16} height={16} /> Tải ảnh ngay
        </button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-neutral-600">
        Lời nhắc sẽ hiện lại khi anh chị mở album sau 3 ngày. Bấm nút chuông để xem lại bất cứ lúc nào.
      </p>
    </Dialog>
  );
}

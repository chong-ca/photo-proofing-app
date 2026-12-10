import type { PublicAlbum } from '@trap-anh/shared';
import { useNow } from '../ui/use-now';
import { formatDateTime, remainingUntil } from './deadline';

type ClosedReason = NonNullable<PublicAlbum['closedReason']>;

const CLOSED_TEXT: Record<ClosedReason, string> = {
  submitted: 'Đã chốt danh sách ảnh. Muốn sửa lựa chọn, hãy nhờ studio mở lại.',
  locked: 'Studio đang tạm khoá album, chưa chọn ảnh được.',
  'deadline-passed': 'Đã hết hạn chọn ảnh. Liên hệ studio nếu cần gia hạn.',
  finished: 'Studio đã nhận danh sách và đang xử lý ảnh.',
  'not-started': 'Album chưa mở để chọn ảnh.',
  'view-only': 'Link này chỉ dùng để xem ảnh.',
};

export function StatusBanner({ album }: { album: PublicAlbum }) {
  const now = useNow(30_000);
  const contact = album.studio.phone ? ` · ${album.studio.name}: ${album.studio.phone}` : '';

  if (album.closedReason === 'view-only') return <Banner tone="info">{CLOSED_TEXT['view-only']}</Banner>;

  if (album.status === 'DELIVERED') {
    return (
      <Banner tone="ok">
        {album.studio.name} đã giao ảnh chỉnh sửa. Mở ảnh có nhãn “Đã sửa” để so sánh trước/sau{album.allowDownload ? ' hoặc tải về' : ''}.
      </Banner>
    );
  }
  if (!album.selectionOpen) {
    const reason = album.closedReason ?? 'locked';
    return (
      <Banner tone={reason === 'submitted' || reason === 'finished' ? 'ok' : 'warn'}>
        {CLOSED_TEXT[reason]}
        {contact}
      </Banner>
    );
  }
  if (!album.selectionDeadline) return null;
  const r = remainingUntil(album.selectionDeadline, now);
  // Server chưa kịp báo quá hạn (poll 15s) nhưng đồng hồ máy đã qua: báo luôn, server sẽ chặn thao tác.
  if (r.passed) return <Banner tone="warn">{CLOSED_TEXT['deadline-passed']}</Banner>;
  return (
    <Banner tone={r.urgent ? 'urgent' : 'info'}>
      {r.label} <span className="opacity-75">(hạn {formatDateTime(album.selectionDeadline)})</span>
    </Banner>
  );
}

const TONES = {
  info: 'bg-sky-50 text-sky-900',
  urgent: 'bg-amber-50 text-amber-900',
  warn: 'bg-red-50 text-red-900',
  ok: 'bg-emerald-50 text-emerald-900',
};

function Banner({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <div className="px-4 pt-4">
      <div role="status" className={`rounded-panel px-4 py-3 text-center text-sm ${TONES[tone]}`}>
        {children}
      </div>
    </div>
  );
}

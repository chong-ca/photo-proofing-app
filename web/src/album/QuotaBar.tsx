import type { PublicAlbum } from '@proofing/shared';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';

interface QuotaBarProps {
  album: PublicAlbum;
  onSubmit: () => void;
  confirming: boolean;
  submitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function QuotaBar({ album, onSubmit, confirming, submitting, onConfirm, onCancel }: QuotaBarProps) {
  const { quota, pickedCount } = album;
  const meId = album.me?.id;
  const mine = meId ? album.photos.filter((p) => p.pickedBy.includes(meId)).length : 0;
  const ratio = quota ? Math.min(1, pickedCount / quota) : 0;
  const remaining = quota === null ? null : Math.max(0, quota - pickedCount);

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-neutral-900" aria-live="polite">
              Đã chọn <span className="text-lg font-semibold">{pickedCount}</span>
              {quota !== null && <span className="text-neutral-500">/{quota}</span>} ảnh
              {meId && <span className="text-neutral-500"> · bạn chọn {mine}</span>}
            </p>
            {quota !== null && (
              <div
                className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-200"
                role="progressbar"
                aria-label="Số ảnh đã chọn so với giới hạn"
                aria-valuemin={0}
                aria-valuemax={quota}
                aria-valuenow={pickedCount}
              >
                <div
                  className={`h-full rounded-full ${pickedCount >= quota ? 'bg-emerald-500' : 'bg-rose-500'}`}
                  style={{ width: `${ratio * 100}%` }}
                />
              </div>
            )}
          </div>
          {album.selectionOpen ? (
            <button type="button" className={btn.primary} disabled={pickedCount === 0} onClick={onSubmit}>
              Chốt
            </button>
          ) : (
            <span className="text-sm font-medium text-neutral-500">
              {album.closedReason === 'submitted' ? 'Đã chốt' : 'Đã khoá'}
            </span>
          )}
        </div>
      </div>

      <Dialog open={confirming} title={`Chốt ${pickedCount} ảnh?`} onClose={onCancel} locked={submitting}>
        <div className="flex flex-col gap-2 text-sm text-neutral-700">
          {remaining !== null && remaining > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
              Bạn còn được chọn thêm {remaining} ảnh nữa.
            </p>
          )}
          {album.choosers.length > 1 && (
            <p>Danh sách gồm ảnh của cả {album.choosers.length} người đã chọn.</p>
          )}
          <p>Sau khi chốt, cả nhà không thay đổi được nữa. Muốn sửa phải nhờ {album.studio.name} mở lại.</p>
        </div>
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className={btn.secondary} onClick={onCancel} disabled={submitting}>
            Xem lại
          </button>
          <button type="button" className={btn.primary} onClick={onConfirm} disabled={submitting}>
            {submitting ? 'Đang chốt…' : 'Chốt và gửi studio'}
          </button>
        </div>
      </Dialog>
    </>
  );
}

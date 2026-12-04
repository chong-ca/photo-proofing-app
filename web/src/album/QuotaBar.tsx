import type { PublicAlbum } from '@proofing/shared';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { HeartIcon } from '../ui/icons';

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
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="pointer-events-auto flex w-full max-w-xl items-center gap-4 rounded-full bg-neutral-900/90 py-2 pl-5 pr-2 text-white shadow-2xl shadow-black/20 backdrop-blur-xl">
          <HeartIcon filled width={20} height={20} className="shrink-0 text-rose-400" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-white/70" aria-live="polite">
              Đã chọn <span className="text-base font-semibold text-white">{pickedCount}</span>
              {quota !== null && <span>/{quota}</span>} ảnh
              {meId && <span className="hidden sm:inline"> · bạn chọn {mine}</span>}
            </p>
            {quota !== null && (
              <div
                className="mt-1 h-1 overflow-hidden rounded-full bg-white/15"
                role="progressbar"
                aria-label="Số ảnh đã chọn so với giới hạn"
                aria-valuemin={0}
                aria-valuemax={quota}
                aria-valuenow={pickedCount}
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ${pickedCount >= quota ? 'bg-emerald-400' : 'bg-rose-400'}`}
                  style={{ width: `${ratio * 100}%` }}
                />
              </div>
            )}
          </div>
          {album.selectionOpen ? (
            <button type="button" className={btn.accent} disabled={pickedCount === 0} onClick={onSubmit}>
              Chốt
            </button>
          ) : (
            <span className="rounded-full bg-white/10 px-4 py-2.5 text-sm font-medium text-white/80">
              {album.closedReason === 'submitted' ? 'Đã chốt' : 'Đã khoá'}
            </span>
          )}
        </div>
      </div>

      <Dialog open={confirming} title={`Chốt ${pickedCount} ảnh?`} onClose={onCancel} locked={submitting}>
        <div className="flex flex-col gap-2 text-sm text-neutral-700">
          {remaining !== null && remaining > 0 && (
            <p className="rounded-2xl bg-amber-50 px-4 py-3 text-amber-900">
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
          <button type="button" className={btn.accent} onClick={onConfirm} disabled={submitting}>
            {submitting ? 'Đang chốt…' : 'Chốt và gửi studio'}
          </button>
        </div>
      </Dialog>
    </>
  );
}

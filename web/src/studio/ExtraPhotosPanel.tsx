import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MAX_EXTRA_PHOTO_QUOTE_VND, type AlbumDetail, type ExtraPhotoDecision, type ExtraPhotoRequest } from '@trap-anh/shared';
import { extraPhotosApi } from '../api/extra-photos';
import { errorMessage } from '../api/http';
import { albumKey, albumsKey } from '../api/studio';
import { btn, input } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { formatVnd } from '../ui/format';
import { useToast } from '../ui/toast';
import { useNow } from '../ui/use-now';

export function ExtraPhotosPanel({ album }: { album: AlbumDetail }) {
  const request = album.extraPhotoRequest;
  if (!request) return null;
  return <RequestCard key={`${request.id}:${request.amount}`} album={album} request={request} />;
}

function RequestCard({ album, request }: { album: AlbumDetail; request: ExtraPhotoRequest }) {
  const quoteId = useId();
  const now = useNow(30_000);
  const [amount, setAmount] = useState(String(request.amount ?? ''));
  const [confirm, setConfirm] = useState<'approve' | 'decline' | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const decide = useMutation({
    mutationFn: (decision: ExtraPhotoDecision) => extraPhotosApi.decide(album.id, request.id, decision),
    onSuccess: async ({ request: saved, quota }) => {
      const queryKey = albumKey(album.id);
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<AlbumDetail>(queryKey, (current) => current && { ...current, quota, extraPhotoRequest: saved });
      setConfirm(null);
      void qc.invalidateQueries({ queryKey });
      void qc.invalidateQueries({ queryKey: albumsKey });
    },
    onError: (error) => {
      toast(errorMessage(error), 'error');
      void qc.invalidateQueries({ queryKey: albumKey(album.id) });
    },
  });

  const active = request.status === 'PENDING' || request.status === 'QUOTED';
  const open = (album.status === 'SENT' || album.status === 'SELECTING') && !album.lockedAt &&
    (!album.selectionDeadline || Date.parse(album.selectionDeadline) > now) &&
    (!album.storageExpiresAt || Date.parse(album.storageExpiresAt) > now);
  const quote = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    decide.mutate({ action: 'quote', amount: Number(amount) });
  };

  return (
    <section aria-label="Yêu cầu mua thêm ảnh" className="mt-4 space-y-3 rounded-panel border border-neutral-200 bg-white p-4">
      <div>
        <h2 className="text-sm font-semibold">Yêu cầu mua thêm {request.quantity} ảnh</h2>
        <p className="mt-1 text-sm text-neutral-600">
          {request.status === 'PENDING' && 'Đang chờ báo giá.'}
          {request.status === 'QUOTED' && request.amount !== null && `Đã báo giá ${formatVnd(request.amount)}. Xác nhận sau khi đã thống nhất với khách.`}
          {request.status === 'APPROVED' && 'Đã xác nhận và tăng số ảnh trong gói.'}
          {request.status === 'DECLINED' && 'Studio đã từ chối yêu cầu.'}
          {request.status === 'CANCELLED' && 'Khách đã chốt trong giới hạn của gói.'}
        </p>
      </div>
      {active && (
        <div className="flex flex-wrap items-end gap-2">
          {open && (
            <form onSubmit={quote} className="flex flex-wrap items-end gap-2">
              <div className="grid gap-1">
                <label htmlFor={quoteId} className="text-sm font-medium">Tổng tiền báo khách (₫)</label>
                <input
                  id={quoteId}
                  className={`${input} w-44`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_EXTRA_PHOTO_QUOTE_VND}
                  step={1}
                  required
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  disabled={decide.isPending}
                />
              </div>
              <button type="submit" className={btn.secondary} disabled={decide.isPending || !amount}>
                {request.status === 'QUOTED' ? 'Cập nhật báo giá' : 'Gửi báo giá'}
              </button>
            </form>
          )}
          {open && request.status === 'QUOTED' && (
            <button type="button" className={btn.primary} disabled={decide.isPending} onClick={() => setConfirm('approve')}>
              Xác nhận mua thêm
            </button>
          )}
          <button type="button" className={btn.ghost} disabled={decide.isPending} onClick={() => setConfirm('decline')}>
            Từ chối
          </button>
        </div>
      )}
      {confirm && (
        <ConfirmDialog
          open
          title={confirm === 'approve' ? 'Xác nhận khách đã mua thêm ảnh?' : 'Từ chối yêu cầu mua thêm ảnh?'}
          confirmLabel={confirm === 'approve' ? 'Tăng số ảnh trong gói' : 'Từ chối yêu cầu'}
          busy={decide.isPending}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm === 'decline') decide.mutate({ action: 'decline' });
            else if (request.amount !== null) decide.mutate({ action: 'approve', amount: request.amount });
          }}
        >
          {confirm === 'approve'
            ? `Xác nhận báo giá ${formatVnd(request.amount ?? 0)} và tăng thêm ${request.quantity} ảnh vào gói.`
            : 'Khách có thể điều chỉnh lựa chọn hoặc gửi yêu cầu mới.'}
        </ConfirmDialog>
      )}
    </section>
  );
}

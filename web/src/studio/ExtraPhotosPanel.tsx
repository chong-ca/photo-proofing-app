import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AlbumDetail, ExtraPhotoDecision, ExtraPhotoRequest } from '@trap-anh/shared';
import { extraPhotosApi } from '../api/extra-photos';
import { errorMessage } from '../api/http';
import { albumKey, albumsKey } from '../api/studio';
import { btn } from '../ui/button';
import { CheckIcon, CloseIcon, ImageIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useNow } from '../ui/use-now';

const REQUEST_STATUS = {
  PENDING: { label: 'Đang chờ studio phản hồi.', background: 'bg-sky-100', icon: 'text-sky-700' },
  APPROVED: { label: 'Đã chấp nhận và tăng số ảnh trong gói.', background: 'bg-emerald-100', icon: 'text-emerald-700' },
  DECLINED: { label: 'Đã từ chối yêu cầu.', background: 'bg-amber-100', icon: 'text-amber-800' },
  CANCELLED: { label: 'Khách đã chốt trong giới hạn của gói.', background: 'bg-amber-100', icon: 'text-amber-800' },
} satisfies Record<ExtraPhotoRequest['status'], { label: string; background: string; icon: string }>;

export function ExtraPhotosPanel({ album }: { album: AlbumDetail }) {
  const request = album.extraPhotoRequest;
  if (!request) return null;
  return <RequestCard key={request.id} album={album} request={request} />;
}

function RequestCard({ album, request }: { album: AlbumDetail; request: ExtraPhotoRequest }) {
  const [dismissed, setDismissed] = useState(false);
  const now = useNow(30_000);
  const qc = useQueryClient();
  const toast = useToast();
  const decide = useMutation({
    mutationFn: (decision: ExtraPhotoDecision) => extraPhotosApi.decide(album.id, request.id, decision),
    onSuccess: async ({ request: saved, quota }) => {
      const queryKey = albumKey(album.id);
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<AlbumDetail>(queryKey, (current) => current && { ...current, quota, extraPhotoRequest: saved });
      void qc.invalidateQueries({ queryKey });
      void qc.invalidateQueries({ queryKey: albumsKey });
    },
    onError: (error) => {
      toast(errorMessage(error), 'error');
      void qc.invalidateQueries({ queryKey: albumKey(album.id) });
    },
  });

  const status = REQUEST_STATUS[request.status];
  const active = request.status === 'PENDING';
  const open = (album.status === 'SENT' || album.status === 'SELECTING') && !album.lockedAt &&
    (!album.selectionDeadline || Date.parse(album.selectionDeadline) > now) &&
    (!album.storageExpiresAt || Date.parse(album.storageExpiresAt) > now);

  const decided = request.status === 'APPROVED' || request.status === 'DECLINED';
  if (decided && (dismissed || decide.data?.request.status !== request.status)) return null;

  return (
    <section
      data-studio-guide="extra-photos"
      aria-label="Yêu cầu thêm ảnh"
      className={`relative mt-5 flex flex-col gap-4 rounded-panel p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 ${status.background}`}
    >
      <div className={`flex min-w-0 items-center gap-3 ${decided ? 'pr-12' : ''}`}>
        <span className={`grid size-10 shrink-0 place-items-center rounded-field bg-surface/75 ${status.icon}`} aria-hidden="true">
          <ImageIcon width={20} height={20} />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-neutral-950">Yêu cầu thêm {request.quantity} ảnh</h2>
          <p role="status" className="mt-1 flex items-center gap-1.5 text-xs text-neutral-600">
            <span
              aria-hidden="true"
              className={`size-1.5 shrink-0 rounded-full bg-current ${status.icon}`}
            />
            {status.label}
          </p>
        </div>
      </div>
      {active && (
        <div className="flex flex-wrap justify-end gap-2 sm:shrink-0">
          <button type="button" className={`${btn.ghost} min-h-10 px-4 hover:bg-surface/60`} disabled={decide.isPending} onClick={() => decide.mutate({ action: 'decline' })}>
            <CloseIcon width={16} height={16} /> Từ chối
          </button>
          {open && (
            <button
              type="button"
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-button bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ action: 'approve' })}
            >
              <CheckIcon aria-hidden="true" width={16} height={16} />
              Chấp nhận
            </button>
          )}
        </div>
      )}
      {decided && (
        <button type="button" aria-label="Ẩn kết quả yêu cầu" onClick={() => setDismissed(true)} className="absolute top-1/2 right-3 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-button text-neutral-700 hover:bg-surface/70">
          <CloseIcon />
        </button>
      )}
    </section>
  );
}

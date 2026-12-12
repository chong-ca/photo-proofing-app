import type { ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MAX_ALBUM_PHOTO_QUOTA, type PublicAlbum } from '@trap-anh/shared';
import { extraPhotosApi } from '../api/extra-photos';
import { errorMessage } from '../api/http';
import { albumKey } from '../api/public';
import { btn } from '../ui/button';
import { useToast } from '../ui/toast';
import { overQuotaBy } from './album-cache';

export function extraPhotosNotice(album: PublicAlbum): string | null {
  if (!album.selectionOpen || !album.me) return null;
  const request = album.extraPhotoRequest;
  if (request?.status === 'PENDING') {
    return `Đã yêu cầu thêm ${request.quantity} ảnh. Đang chờ studio phản hồi.`;
  }
  if (request?.status === 'DECLINED') {
    return 'Studio đã từ chối.';
  }
  return null;
}

export function QuotaNotice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="max-w-[min(22rem,calc(100vw-2rem))] rounded-panel bg-surface px-3 py-2 text-sm text-neutral-800 shadow-sm">
      {children}
    </p>
  );
}

export function ExtraPhotosPrompt({ token, album, notice }: { token: string; album: PublicAlbum; notice: string | null }) {
  const qc = useQueryClient();
  const toast = useToast();
  const queryKey = albumKey(token);
  const send = useMutation({
    mutationFn: () => extraPhotosApi.request(token),
    onSuccess: async (request) => {
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<PublicAlbum>(queryKey, (current) => current && { ...current, extraPhotoRequest: request });
      await qc.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      toast(errorMessage(error), 'error');
      void qc.invalidateQueries({ queryKey });
    },
  });
  if (!album.selectionOpen || !album.me) return null;

  const over = overQuotaBy(album);
  const canRequest = album.extraPhotoRequest?.status !== 'PENDING' && over > 0 && album.pickedCount <= MAX_ALBUM_PHOTO_QUOTA;
  if (notice) {
    return (
      <QuotaNotice>
        {notice}
        {canRequest && (
          <>
            {' '}
            <button
              type="button"
              className="whitespace-nowrap font-medium text-primary underline underline-offset-2 disabled:opacity-50"
              disabled={send.isPending}
              onClick={() => send.mutate()}
            >
              {send.isPending ? 'Đang gửi…' : 'Gửi lại yêu cầu'}
            </button>
          </>
        )}
      </QuotaNotice>
    );
  }
  if (!canRequest) return null;

  return (
    <button
      type="button"
      className={`${btn.secondary} bg-surface shadow-sm`}
      disabled={send.isPending}
      onClick={() => send.mutate()}
    >
      {send.isPending ? 'Đang gửi yêu cầu…' : `Yêu cầu thêm ${over} ảnh`}
    </button>
  );
}

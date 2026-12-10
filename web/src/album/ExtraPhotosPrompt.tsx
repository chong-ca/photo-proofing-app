import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MAX_ALBUM_PHOTO_QUOTA, type PublicAlbum } from '@trap-anh/shared';
import { extraPhotosApi } from '../api/extra-photos';
import { errorMessage } from '../api/http';
import { albumKey } from '../api/public';
import { btn } from '../ui/button';
import { formatVnd } from '../ui/format';
import { useToast } from '../ui/toast';
import { overQuotaBy } from './album-cache';

export function ExtraPhotosPrompt({ token, album }: { token: string; album: PublicAlbum }) {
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

  const request = album.extraPhotoRequest;
  const over = overQuotaBy(album);
  const canRequest = over > 0 && album.pickedCount <= MAX_ALBUM_PHOTO_QUOTA;
  if (request?.status === 'PENDING') {
    return <p role="status" className={statusClass}>Đã yêu cầu thêm {request.quantity} ảnh. Đang chờ studio báo giá.</p>;
  }
  if (request?.status === 'QUOTED' && request.amount !== null) {
    return (
      <p role="status" className={statusClass}>
        Studio báo giá {formatVnd(request.amount)} cho {request.quantity} ảnh thêm. Liên hệ studio để xác nhận.
      </p>
    );
  }
  if (!canRequest) {
    return request?.status === 'APPROVED' && album.pickedCount > 0 && over === 0
      ? <p role="status" className={statusClass}>Studio đã thêm {request.quantity} ảnh vào gói. Bạn có thể chốt.</p>
      : null;
  }

  return (
    <div className="flex flex-col items-end gap-2">
      {request?.status === 'DECLINED' && (
        <p role="status" className={statusClass}>Studio đã từ chối yêu cầu thêm {request.quantity} ảnh.</p>
      )}
      <button
        type="button"
        className={`${btn.secondary} bg-white shadow-sm`}
        disabled={send.isPending}
        onClick={() => send.mutate()}
      >
        {send.isPending ? 'Đang gửi yêu cầu…' : `Yêu cầu thêm ${over} ảnh`}
      </button>
    </div>
  );
}

const statusClass = 'max-w-[min(22rem,calc(100vw-2rem))] rounded-panel bg-white px-3 py-2 text-sm text-neutral-800 shadow-sm ring-1 ring-neutral-900/10';

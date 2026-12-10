import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { albumKey, publicApi } from '../api/public';
import { ApiError } from '../api/http';
import { FullScreenMessage } from '../NotFoundPage';
import { btn } from '../ui/button';
import { AlbumView } from './AlbumView';
import { PinGate } from './PinGate';

// Cả nhà chọn trên nhiều máy: poll để thấy lựa chọn của nhau, quota vẫn do server kiểm.
export const ALBUM_POLL_MS = 15_000;

export function AlbumPage() {
  const { token = '' } = useParams();
  const query = useQuery({
    queryKey: albumKey(token),
    queryFn: ({ signal }) => publicApi.view(token, signal),
    refetchInterval: ALBUM_POLL_MS,
    refetchOnWindowFocus: true,
  });

  const err = query.error;
  if (err instanceof ApiError && err.status === 401 && err.body.pinRequired) return <PinGate token={token} />;
  if (err instanceof ApiError && (err.status === 404 || err.status === 410)) {
    return (
      <FullScreenMessage
        title={err.status === 404 ? 'Không tìm thấy album' : 'Album đã hết hạn lưu trữ'}
        detail={
          err.status === 404
            ? 'Đường link có thể bị sai hoặc album đã bị xoá. Hãy hỏi lại studio.'
            : 'Studio đã dọn ảnh của album này. Liên hệ studio nếu bạn cần lại ảnh.'
        }
      />
    );
  }
  // Có dữ liệu cũ mà lần poll sau lỗi mạng thì vẫn hiện album, không đá khách ra màn lỗi.
  if (query.data) return <AlbumView key={token} token={token} album={query.data} />;
  if (query.isPending) return <FullScreenMessage title="Đang mở album…" />;
  return (
    <FullScreenMessage
      title="Không mở được album"
      detail="Kiểm tra kết nối mạng rồi thử lại."
      action={
        <button type="button" className={btn.secondary} onClick={() => void query.refetch()}>
          Thử lại
        </button>
      }
    />
  );
}

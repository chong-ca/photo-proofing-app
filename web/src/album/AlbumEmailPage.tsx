import { useMutation } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import { albumEmailActionSchema } from '@trap-anh/shared';
import { FullScreenMessage } from '../NotFoundPage';
import { albumEmailApi } from '../api/album-email';
import { errorMessage } from '../api/http';
import { btn } from '../ui/button';

export function AlbumEmailPage() {
  const { hash } = useLocation();
  const params = new URLSearchParams(hash.slice(1));
  const unsubscribe = params.has('unsubscribe');
  const parsed = albumEmailActionSchema.safeParse({ token: params.get(unsubscribe ? 'unsubscribe' : 'confirm') });
  const action = useMutation({
    mutationFn: async (token: string) => {
      if (!unsubscribe) return albumEmailApi.confirm(token);
      await albumEmailApi.unsubscribe(token);
      return null;
    },
  });
  if (!parsed.success) {
    return <FullScreenMessage title="Liên kết email không hợp lệ" detail="Hãy mở lại đường dẫn trong email." />;
  }
  if (action.isSuccess) {
    return action.data ? (
      <FullScreenMessage
        title="Đã xác nhận nhận thông báo"
        action={<Link className={btn.primary} to={action.data.albumPath} replace>Mở album</Link>}
      />
    ) : <FullScreenMessage title="Đã huỷ nhận thông báo cho album này" />;
  }
  return (
    <FullScreenMessage
      title={unsubscribe ? 'Huỷ nhận thông báo' : 'Xác nhận nhận thông báo'}
      detail={unsubscribe
        ? 'Bạn sẽ ngừng nhận email cho album này.'
        : 'Xác nhận địa chỉ email để nhận nhắc hạn và thông báo từ studio cho album này.'}
      action={(
        <>
          {action.isError && <p role="alert" className="text-sm text-red-700">{errorMessage(action.error)}</p>}
          <button type="button" className={btn.primary} disabled={action.isPending} onClick={() => action.mutate(parsed.data.token)}>
            {action.isPending ? 'Đang xử lý…' : unsubscribe ? 'Huỷ nhận email' : 'Xác nhận email'}
          </button>
        </>
      )}
    />
  );
}

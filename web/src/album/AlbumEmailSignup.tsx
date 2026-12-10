import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DISPLAY_NAME_MAX, albumEmailSignupSchema, joinRequestSchema, type Chooser } from '@trap-anh/shared';
import { albumEmailApi } from '../api/album-email';
import { ApiError, errorMessage } from '../api/http';
import { albumKey, publicApi } from '../api/public';
import { Dialog } from '../ui/Dialog';
import { btn, input } from '../ui/button';
import { BellIcon } from '../ui/icons';

export function AlbumEmailSignup({ token, chooser }: { token: string; chooser: Chooser | null }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [formError, setFormError] = useState('');
  const [needsName, setNeedsName] = useState(false);
  const qc = useQueryClient();
  const askName = needsName || !chooser;
  const request = useMutation({
    mutationFn: async ({ address, displayName }: { address: string; displayName?: string }) => {
      if (displayName) {
        const me = await publicApi.join(token, displayName);
        qc.setQueryData<Awaited<ReturnType<typeof publicApi.view>>>(albumKey(token), (album) => album && { ...album, me });
        setNeedsName(false);
        void qc.invalidateQueries({ queryKey: albumKey(token) });
      }
      await albumEmailApi.signup(token, address);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.body.needsName) setNeedsName(true);
    },
  });

  return (
    <div className="mx-auto flex max-w-[1600px] justify-end px-3 pt-2 sm:px-4">
      <button type="button" className={btn.ghost} onClick={() => setOpen(true)}>
        <BellIcon width={17} height={17} /> Nhận thông báo qua email
      </button>
      <Dialog open={open} title="Nhận thông báo cho album này" onClose={() => setOpen(false)}>
        {request.isSuccess ? (
          <div className="grid gap-4">
            <p role="status" className="text-sm text-neutral-700">
              Đã nhận yêu cầu. Nếu email này chưa được xác nhận cho bạn trong album, hãy kiểm tra hộp thư để xác nhận.
            </p>
            <button type="button" className={btn.primary} onClick={() => {
              setEmail('');
              request.reset();
              setOpen(false);
            }}>Xong</button>
          </div>
        ) : (
          <form className="grid gap-4" onSubmit={(event) => {
            event.preventDefault();
            const address = albumEmailSignupSchema.safeParse({ email: email.trim() });
            const display = joinRequestSchema.safeParse({ displayName: name });
            if (!address.success || (askName && !display.success)) {
              setFormError(address.error?.issues[0]?.message ?? display.error?.issues[0]?.message ?? 'Kiểm tra lại thông tin.');
              return;
            }
            setFormError('');
            request.mutate({
              address: address.data.email,
              ...(askName && display.success ? { displayName: display.data.displayName } : {}),
            });
          }}>
            <p className="text-sm text-neutral-600">Nhận nhắc hạn chọn ảnh, hạn mở album, tin studio mở lại album và phản hồi góp ý của bạn.</p>
            {askName && (
              <label className="grid gap-1 text-sm font-medium">Tên hiển thị
                <input className={input} autoComplete="name" maxLength={DISPLAY_NAME_MAX} value={name} onChange={(event) => setName(event.target.value)} required />
              </label>
            )}
            <label className="grid gap-1 text-sm font-medium">Email
              <input className={input} type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} required />
            </label>
            {(formError || request.isError) && (
              <p role="alert" className="text-sm text-red-700">{formError || errorMessage(request.error)}</p>
            )}
            <button type="submit" className={btn.primary} disabled={request.isPending}>
              {request.isPending ? 'Đang đăng ký…' : 'Gửi email xác nhận'}
            </button>
          </form>
        )}
      </Dialog>
    </div>
  );
}

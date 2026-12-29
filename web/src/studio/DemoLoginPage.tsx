import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { demoLoginRequestSchema } from '@trap-anh/shared';
import { meKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn } from '../ui/button';
import { AuthShell } from './AuthPages';

export function DemoLoginPage() {
  const { hash } = useLocation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? '';
  const validToken = demoLoginRequestSchema.safeParse({ token }).success;
  const { mutate, isError, error } = useMutation({
    mutationFn: studioApi.demoLogin,
    onSuccess: (user) => {
      // Trình duyệt có thể đang giữ dữ liệu của studio khác vừa đăng nhập.
      qc.clear();
      qc.setQueryData(meKey, user);
      void navigate('/studio', { replace: true });
    },
  });

  useEffect(() => {
    if (validToken) mutate({ token });
  }, [mutate, token, validToken]);

  return (
    <AuthShell title="Xem thử studio" footer={<Link className="font-medium text-primary hover:underline" to="/studio/login" replace>Đăng nhập studio của bạn</Link>}>
      {!validToken ? (
        <p role="alert" className="text-sm text-neutral-700">Link xem thử không hợp lệ. Hãy kiểm tra lại link được gửi.</p>
      ) : isError ? (
        <div className="grid gap-3">
          <p role="alert" className="text-sm text-error">{errorMessage(error)}</p>
          <button type="button" className={btn.secondary} onClick={() => mutate({ token })}>Thử lại</button>
        </div>
      ) : (
        <p role="status" className="text-center text-sm text-neutral-600">Đang mở studio demo…</p>
      )}
    </AuthShell>
  );
}

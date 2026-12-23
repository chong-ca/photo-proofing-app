import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { forgotPasswordRequestSchema, PASSWORD_MIN, resetPasswordRequestSchema } from '@trap-anh/shared';
import { studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { AuthShell, Field } from './AuthPages';

const LoginLink = () => <Link className="font-medium text-primary hover:underline" to="/studio/login" replace>Quay về đăng nhập</Link>;

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const send = useMutation({ mutationFn: studioApi.forgotPassword });
  return (
    <AuthShell title="Quên mật khẩu" footer={<LoginLink />}>
      {send.isSuccess ? <p role="status" className="text-sm leading-relaxed text-neutral-700">Nếu email đã đăng ký và có thể nhận thư, bạn sẽ nhận được link đặt lại mật khẩu. Hãy kiểm tra cả thư rác.</p> : (
        <form className="flex flex-col gap-3" onSubmit={(event) => {
          event.preventDefault();
          const parsed = forgotPasswordRequestSchema.safeParse({ email });
          setError(parsed.success ? undefined : 'Email không hợp lệ');
          if (parsed.success) send.mutate(parsed.data);
        }} noValidate>
          <p className="text-sm text-neutral-600">Nhập email bạn dùng để đăng nhập Studio.</p>
          <Field label="Email" error={error}><input className={input} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          {send.isError && <p role="alert" className="text-sm text-error">{errorMessage(send.error)}</p>}
          <button className={btn.primary} type="submit" disabled={send.isPending}>{send.isPending ? 'Đang gửi…' : 'Gửi link đặt lại mật khẩu'}</button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? '';
  const validToken = /^[A-Za-z0-9_-]{43}$/.test(token);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string>();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [done, setDone] = useState(false);
  const reset = useMutation({ mutationFn: studioApi.resetPassword, onSuccess: () => {
    qc.clear();
    // Bỏ token đã sử dụng khỏi thanh địa chỉ và lịch sử hiện tại.
    setDone(true);
    void navigate('/studio/reset-password', { replace: true });
    setPassword(''); setConfirm('');
  } });
  const requestAgain = <Link className="font-medium text-primary hover:underline" to="/studio/forgot-password">Yêu cầu link mới</Link>;
  return (
    <AuthShell title="Đặt lại mật khẩu" footer={<LoginLink />}>
      {done ? <p role="status" className="text-sm text-neutral-700">Đã đổi mật khẩu. Các phiên đăng nhập cũ đã bị thu hồi. Hãy đăng nhập bằng mật khẩu mới.</p> : !validToken ? (
        <p role="alert" className="text-sm text-neutral-700">Link không hợp lệ. {requestAgain}</p>
      ) : (
        <form className="flex flex-col gap-3" noValidate onSubmit={(e) => {
          e.preventDefault();
          const parsed = resetPasswordRequestSchema.safeParse({ token, password });
          if (!parsed.success) { setError(parsed.error.issues[0]?.message); return; }
          if (password !== confirm) { setError('Hai mật khẩu chưa khớp'); return; }
          setError(undefined);
          reset.mutate(parsed.data);
        }}>
          <Field label={`Mật khẩu mới (tối thiểu ${PASSWORD_MIN} ký tự)`}><input className={input} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <Field label="Nhập lại mật khẩu"><input className={input} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
          {reset.isError && <p role="alert" className="text-sm text-error">{errorMessage(reset.error)} {requestAgain}</p>}
          <button className={btn.primary} type="submit" disabled={reset.isPending}>{reset.isPending ? 'Đang lưu…' : 'Đặt lại mật khẩu'}</button>
        </form>
      )}
    </AuthShell>
  );
}

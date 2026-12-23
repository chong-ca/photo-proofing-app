import { useState } from 'react';
import { ThemeToggle } from '../ui/Theme';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { loginRequestSchema, PASSWORD_MIN, registerRequestSchema, type SessionUser } from '@trap-anh/shared';
import { meKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { fieldErrors } from '../ui/form';
import { LogoutIcon, UserIcon } from '../ui/icons';
import { PRODUCT_MARK_URL, PRODUCT_NAME } from '../ui/product-brand';

function useAfterAuth() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  return (user: SessionUser) => {
    qc.setQueryData(meKey, user);
    // Chỉ quay lại trang nội bộ của studio, không nhảy theo đường dẫn lạ trong state.
    void navigate(from?.startsWith('/studio') ? from : '/studio', { replace: true });
  };
}

export function LoginPage() {
  const done = useAfterAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useMutation({ mutationFn: studioApi.login, onSuccess: done });

  return (
    <AuthShell title="Đăng nhập studio" footer={<>Chưa có tài khoản? <Link className="font-medium text-neutral-900 underline-offset-4 hover:underline" to="/studio/register">Đăng ký</Link></>}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = loginRequestSchema.safeParse({ email, password });
          if (parsed.success) login.mutate(parsed.data);
        }}
      >
        <Field label="Email">
          <input className={input} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Mật khẩu">
          <input
            className={input}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <Link to="/studio/forgot-password" className="self-end text-sm font-medium text-primary hover:underline">Quên mật khẩu?</Link>
        {login.isError && (
          <p role="alert" className="text-sm text-error">
            {errorMessage(login.error)}
          </p>
        )}
        <button type="submit" className={btn.primary} disabled={login.isPending}>
          <LogoutIcon width={16} height={16} /> {login.isPending ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const done = useAfterAuth();
  const [form, setForm] = useState({ studioName: '', email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const register = useMutation({ mutationFn: studioApi.register, onSuccess: done });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });

  return (
    <AuthShell title="Tạo tài khoản studio" footer={<>Đã có tài khoản? <Link className="font-medium text-neutral-900 underline-offset-4 hover:underline" to="/studio/login">Đăng nhập</Link></>}>
      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = registerRequestSchema.safeParse(form);
          setErrors(parsed.success ? {} : fieldErrors(parsed.error.issues));
          if (parsed.success) register.mutate(parsed.data);
        }}
      >
        <Field label="Tên studio" error={errors.studioName}>
          <input className={input} value={form.studioName} onChange={set('studioName')} autoComplete="organization" />
        </Field>
        <Field label="Email" error={errors.email}>
          <input className={input} type="email" value={form.email} onChange={set('email')} autoComplete="email" />
        </Field>
        <Field label={`Mật khẩu (tối thiểu ${PASSWORD_MIN} ký tự)`} error={errors.password}>
          <input className={input} type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />
        </Field>
        {register.isError && (
          <p role="alert" className="text-sm text-error">
            {errorMessage(register.error)}
          </p>
        )}
        <button type="submit" className={btn.primary} disabled={register.isPending}>
          <UserIcon width={16} height={16} /> {register.isPending ? 'Đang tạo…' : 'Tạo tài khoản'}
        </button>
      </form>
    </AuthShell>
  );
}

export function AuthShell({ title, children, footer }: { title: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-neutral-50 p-4">
      <ThemeToggle corner />
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-panel bg-surface p-8 shadow-xl shadow-neutral-900/5">
        <div className="text-center">
          <Link to="/" className="mx-auto mb-4 flex w-fit items-center gap-2 rounded-button font-semibold text-neutral-800">
            <img src={PRODUCT_MARK_URL} width={36} height={36} alt="" />
            {PRODUCT_NAME}
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{title}</h1>
        </div>
        {children}
        <p className="text-center text-sm text-neutral-500">{footer}</p>
      </div>
    </main>
  );
}

export function Field({ label, error, children, hint }: { label: string; error?: string | undefined; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
      {label}
      {children}
      {hint && !error && <span className="text-xs font-normal text-neutral-500">{hint}</span>}
      {error && <span className="text-xs font-normal text-error">{error}</span>}
    </label>
  );
}

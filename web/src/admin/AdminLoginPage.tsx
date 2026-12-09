import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { adminLoginRequestSchema } from '@trap-anh/shared';
import { adminApi, adminMeKey } from '../api/admin';
import { errorMessage } from '../api/http';
import { AuthShell, Field } from '../studio/AuthPages';
import { btn, input } from '../ui/button';

export function AdminLoginPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useMutation({
    mutationFn: adminApi.login,
    onSuccess: (admin) => {
      qc.setQueryData(adminMeKey, admin);
      void navigate('/admin', { replace: true });
    },
  });

  return (
    <AuthShell title="Quản trị hệ thống" footer="Chỉ dành cho quản trị viên nền tảng.">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = adminLoginRequestSchema.safeParse({ email, password });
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
        {login.isError && (
          <p role="alert" className="text-sm text-red-600">
            {errorMessage(login.error)}
          </p>
        )}
        <button type="submit" className={btn.primary} disabled={login.isPending}>
          {login.isPending ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>
      </form>
    </AuthShell>
  );
}

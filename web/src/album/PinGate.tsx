import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { albumKey, publicApi } from '../api/public';
import { ApiError, errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { ThemeToggle } from '../ui/Theme';
import { useNow } from '../ui/use-now';

export function PinGate({ token }: { token: string }) {
  const qc = useQueryClient();
  const [pin, setPin] = useState('');
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const now = useNow(1000);
  const mutation = useMutation({
    mutationFn: (value: string) => publicApi.unlock(token, value),
    onSuccess: () => qc.invalidateQueries({ queryKey: albumKey(token) }),
    onError: (err) => {
      setPin('');
      if (err instanceof ApiError && err.body.retryAfterSeconds) {
        setLockedUntil(Date.now() + err.body.retryAfterSeconds * 1000);
      }
    },
  });

  const waitSeconds = lockedUntil === null ? 0 : Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const locked = waitSeconds > 0;
  const { reset } = mutation;
  useEffect(() => {
    // Hết thời gian khoá thì bỏ thông báo lỗi cũ để khách nhập lại.
    if (lockedUntil !== null && !locked) reset();
  }, [lockedUntil, locked, reset]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <ThemeToggle corner />
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-2xl" aria-hidden="true">
          🔒
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Album được bảo vệ</h1>
        <p className="mt-1.5 text-sm text-neutral-500">Nhập mã PIN studio đã gửi kèm đường link.</p>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate(pin);
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-medium text-neutral-700">
          Mã PIN
          <input
            className={`${input} py-3.5 text-center text-2xl font-semibold tracking-[0.5em]`}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{4,6}"
            minLength={4}
            maxLength={6}
            disabled={locked}
            autoFocus
            required
          />
        </label>
        {mutation.isError && (
          <p role="alert" className="text-center text-sm text-error">
            {locked
              ? `Nhập sai quá nhiều lần. Thử lại sau ${formatWait(waitSeconds)}.`
              : errorMessage(mutation.error)}
          </p>
        )}
        <button type="submit" className={btn.primary} disabled={locked || pin.length < 4 || mutation.isPending}>
          {mutation.isPending ? 'Đang kiểm tra…' : 'Mở album'}
        </button>
      </form>
    </main>
  );
}

function formatWait(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m} phút ${String(s).padStart(2, '0')} giây` : `${s} giây`;
}

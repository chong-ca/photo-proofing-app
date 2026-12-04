import { useEffect, useState } from 'react';
import type { HealthResponse } from '@proofing/shared';
import { fetchHealth } from './api/health';

type ApiState =
  | { kind: 'loading' }
  | { kind: 'ok'; health: HealthResponse }
  | { kind: 'error' };

export function App() {
  const [api, setApi] = useState<ApiState>({ kind: 'loading' });

  useEffect(() => {
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal)
      .then((health) => setApi({ kind: 'ok', health }))
      .catch(() => {
        if (!ctrl.signal.aborted) setApi({ kind: 'error' });
      });
    return () => ctrl.abort();
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold text-neutral-900">Photo Proofing</h1>
      <p role="status" className="text-sm text-neutral-600">
        {api.kind === 'loading' && 'Đang kiểm tra kết nối API…'}
        {api.kind === 'ok' && `API sẵn sàng · v${api.health.version}`}
        {api.kind === 'error' && 'Không kết nối được API'}
      </p>
    </main>
  );
}

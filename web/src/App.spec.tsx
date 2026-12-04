import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { App } from './App';

function stubFetch(impl: () => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('App', () => {
  it('hiện trạng thái đang kiểm tra khi chưa có phản hồi', () => {
    stubFetch(() => new Promise<Response>(() => undefined));
    render(<App />);
    expect(screen.getByRole('status')).toHaveTextContent('Đang kiểm tra');
  });

  it('hiện version khi API trả đúng schema', async () => {
    const fetchFn = stubFetch(() =>
      json({ status: 'ok', version: '0.1.0', time: '2026-12-03T10:00:00.000Z' }),
    );
    render(<App />);
    expect(await screen.findByText('API sẵn sàng · v0.1.0')).toBeInTheDocument();
    expect(fetchFn).toHaveBeenCalledWith('/api/health', expect.anything());
  });

  it('báo lỗi khi API trả 500', async () => {
    stubFetch(() => json({ message: 'boom' }, 500));
    render(<App />);
    expect(await screen.findByText('Không kết nối được API')).toBeInTheDocument();
  });

  it('báo lỗi khi body sai schema', async () => {
    stubFetch(() => json({ status: 'ok' }));
    render(<App />);
    expect(await screen.findByText('Không kết nối được API')).toBeInTheDocument();
  });

  it('báo lỗi khi mất mạng', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    render(<App />);
    expect(await screen.findByText('Không kết nối được API')).toBeInTheDocument();
  });
});

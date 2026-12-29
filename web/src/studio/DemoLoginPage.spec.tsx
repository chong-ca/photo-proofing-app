import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { album, createFakeStudioApi } from '../test/fake-studio-api';
import { renderApp } from '../test/render-app';

const token = 'a'.repeat(43);

describe('Link xem thử studio', () => {
  it('mở link là vào thẳng studio, bỏ token khỏi địa chỉ và báo chế độ chỉ xem', async () => {
    const fake = createFakeStudioApi({ loggedIn: false, demoToken: token, albums: [album('a1', { title: 'Cưới Mai & Nam' })] });
    vi.stubGlobal('fetch', fake.fetchMock);
    const { router } = renderApp(`/studio/demo#token=${token}`);
    expect(await screen.findByText(/Cưới Mai & Nam/)).toBeInTheDocument();
    expect(screen.getByText(/Bạn đang xem thử/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/studio');
    expect(router.state.location.hash).toBe('');
  });

  it('link bị thu hồi: báo lỗi, không vào studio', async () => {
    const fake = createFakeStudioApi({ loggedIn: false, demoToken: 'b'.repeat(43) });
    vi.stubGlobal('fetch', fake.fetchMock);
    const { router } = renderApp(`/studio/demo#token=${token}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('Link xem thử không hợp lệ');
    expect(router.state.location.pathname).toBe('/studio/demo');
  });

  it('link thiếu token: báo lỗi, không gọi server', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderApp('/studio/demo');
    expect(await screen.findByRole('alert')).toHaveTextContent('Link xem thử không hợp lệ');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

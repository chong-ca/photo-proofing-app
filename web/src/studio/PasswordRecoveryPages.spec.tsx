import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderApp } from '../test/render-app';

const token = 'a'.repeat(43);

describe('Khôi phục mật khẩu Studio', () => {
  it('gửi yêu cầu email, hiển thị thông báo chung', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 202 })));
    vi.stubGlobal('fetch', fetchMock);
    renderApp('/studio/login');
    fireEvent.click(screen.getByRole('link', { name: 'Quên mật khẩu?' }));
    await screen.findByRole('button', { name: 'Gửi link đặt lại mật khẩu' });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' Studio@Example.test ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi link đặt lại mật khẩu' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Nếu email đã đăng ký');
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/forgot-password', expect.objectContaining({ body: '{"email":"studio@example.test"}' }));
  });

  it('không gửi request nếu mật khẩu chưa khớp, sau reset báo đăng nhập lại', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetchMock);
    renderApp(`/studio/reset-password#token=${token}`);
    fireEvent.change(await screen.findByLabelText(/Mật khẩu mới/), { target: { value: 'mat-khau-moi' } });
    fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu'), { target: { value: 'khac-nhau' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('chưa khớp');
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu'), { target: { value: 'mat-khau-moi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Đã đổi mật khẩu');
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/reset-password', expect.objectContaining({ body: JSON.stringify({ token, password: 'mat-khau-moi' }) }));
  });

  it('link không hợp lệ thì không hiện form và có lối yêu cầu lại', async () => {
    renderApp('/studio/reset-password#token=abc');
    expect(await screen.findByRole('alert')).toHaveTextContent('Link không hợp lệ');
    expect(screen.getByRole('link', { name: 'Yêu cầu link mới' })).toHaveAttribute('href', '/studio/forgot-password');
  });
});

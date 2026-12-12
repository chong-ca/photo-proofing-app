import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createFakeApi, TOKEN } from '../test/fake-public-api';
import { renderApp } from '../test/render-app';

afterEach(() => localStorage.clear());

it('ghi nhớ giao diện studio và album riêng, kể cả khi mở lại link có PIN', async () => {
  const fake = createFakeApi({ pin: '2468' });
  vi.stubGlobal('fetch', fake.fetchMock);
  const root = document.documentElement;
  const toggle = () => screen.getByRole('button', { name: 'Giao diện tối' });
  const { router, unmount } = renderApp('/studio/login');
  expect(toggle()).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(toggle());
  expect(root).toHaveAttribute('data-theme', 'dark');

  const albumPath = `/a/${TOKEN}`;
  await act(() => router.navigate(albumPath));
  await screen.findByRole('heading', { name: 'Album được bảo vệ' });
  expect(root).toHaveAttribute('data-theme', 'light');
  fireEvent.click(toggle());

  await act(() => router.navigate('/studio/login'));
  expect(toggle()).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(toggle());
  expect(root).toHaveAttribute('data-theme', 'light');
  unmount();
  expect(root).not.toHaveAttribute('data-theme');

  renderApp(albumPath);
  await screen.findByRole('heading', { name: 'Album được bảo vệ' });
  expect(toggle()).toHaveAttribute('aria-pressed', 'true');
  expect(root).toHaveAttribute('data-theme', 'dark');
});

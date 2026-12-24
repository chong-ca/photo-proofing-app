import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ViewerSlide } from './ViewerSlide';

const photo = (n: number) => ({ id: String(n), width: 1200, height: 800, previewUrl: `/preview/${n}.webp`, thumbUrl: `/thumb/${n}.webp` });
const frame = (n: number) => <ViewerSlide photo={photo(n)} index={n} mobile={false}><img src={photo(n).previewUrl} alt={`Ảnh ${n}`} /></ViewerSlide>;

afterEach(() => vi.useRealTimers());

it('slide hai chiều, không animate ảnh đầu tiên và dọn lớp cũ sau thao tác nhanh', () => {
  vi.useFakeTimers();
  const { container, rerender } = render(frame(1));
  expect(container.querySelector('[data-viewer-slide-out]')).toBeNull();
  expect(screen.getByRole('img', { name: 'Ảnh 1' })).toBeInTheDocument();

  rerender(frame(2));
  expect(container.querySelector('[data-viewer-slide-in]')).toHaveAttribute('data-viewer-slide-in', 'next');
  expect(container.querySelector('[data-viewer-slide-out]')).toHaveAttribute('data-viewer-slide-out', 'next');
  expect(screen.queryByRole('img', { name: 'Ảnh 1' })).not.toBeInTheDocument();

  rerender(frame(3));
  rerender(frame(2));
  expect(container.querySelector('[data-viewer-slide-in]')).toHaveAttribute('data-viewer-slide-in', 'prev');
  expect(container.querySelectorAll('[data-viewer-slide-out]')).toHaveLength(1);
  expect(screen.getByRole('img', { name: 'Ảnh 2' })).toBeInTheDocument();

  act(() => { vi.advanceTimersByTime(350); });
  expect(container.querySelector('[data-viewer-slide-in]')).toBeNull();
  expect(container.querySelector('[data-viewer-slide-out]')).toBeNull();
  expect(screen.getByRole('img', { name: 'Ảnh 2' })).toBeInTheDocument();
});

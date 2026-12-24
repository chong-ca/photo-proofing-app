import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import { studioApi } from '../api/studio';
import { album, createFakeStudioApi, studioPhoto } from '../test/fake-studio-api';
import { renderApp } from '../test/render-app';
import { ToastProvider } from '../ui/toast';
import { UploadPanel } from './UploadPanel';
import { useUploader } from './use-uploader';
import { UPLOAD_CONCURRENCY, xhrPut } from './upload-queue';
import type * as UploadQueue from './upload-queue';

vi.mock('./upload-queue', async (importOriginal) => ({
  ...await importOriginal<typeof UploadQueue>(),
  xhrPut: vi.fn(() => Promise.resolve()),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.mocked(xhrPut).mockClear();
});

it('retry qua UI: ảnh lỗi presign và finalize chạy chung pool, không PUT lại ảnh đã gửi', async () => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ enabled: false, job: null }))));
  const detail = album('a1');
  let retrying = false;
  let active = 0;
  let peak = 0;
  const total = UPLOAD_CONCURRENCY + 3;
  const files = Array.from({ length: total }, (_, i) => new File(['photo'], `${i}.jpg`, { type: 'image/jpeg' }));
  const presign = vi.spyOn(studioApi, 'presign').mockImplementation((_albumId, body) => {
    if (!retrying && body.files.some(({ fileName }) => Number(fileName.split('.')[0]) % 2 === 0)) {
      return Promise.reject(new ApiError(429, { message: 'Thử lại sau' }));
    }
    return Promise.resolve({ uploads: body.files.map(({ fileName }) => ({ fileName, key: `key/${fileName}`, url: `https://storage.test/${fileName}` })) });
  });
  const finalize = vi.spyOn(studioApi, 'finalize').mockImplementation(async () => {
    if (!retrying) throw new ApiError(429, { message: 'Thử lại sau' });
    active++;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 30));
    active--;
    return { ...studioPhoto(1), thumbUrl: '/thumb.webp', previewUrl: '/preview.webp' };
  });
  function Panel() {
    const uploader = useUploader(detail.id);
    return <UploadPanel album={detail} uploader={uploader} />;
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><ToastProvider><Panel /></ToastProvider></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText('Chọn ảnh từ máy'), { target: { files } });
  const button = await screen.findByRole('button', { name: `Thử lại ${total} ảnh lỗi` });
  expect(xhrPut).toHaveBeenCalledTimes(Math.floor(total / 2));
  presign.mockClear();
  retrying = true;
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByText(`Xong ${total}/${total}`)).toBeInTheDocument());
  expect(peak).toBe(UPLOAD_CONCURRENCY);
  expect(presign).toHaveBeenCalledTimes(1);
  expect(presign.mock.calls[0]?.[1].files.map((f) => f.fileName)).toEqual(files.filter((_, i) => i % 2 === 0).map((f) => f.name));
  expect(xhrPut).toHaveBeenCalledTimes(total);
  expect(finalize).toHaveBeenCalledTimes(total + Math.floor(total / 2));
  expect(screen.queryByRole('button', { name: /Thử lại.*ảnh lỗi/ })).not.toBeInTheDocument();
});


it('đổi tab chỉ dọn lịch sử upload xong, giữ ảnh đang xử lý và ảnh lỗi để retry', async () => {
  const fake = createFakeStudioApi({ albums: [album('a1')] });
  vi.stubGlobal('fetch', fake.fetchMock);
  vi.spyOn(studioApi, 'presign').mockImplementation((_albumId, body) => Promise.resolve({
    uploads: body.files.map(({ fileName }) => ({ fileName, key: `key/${fileName}`, url: `https://storage.test/${fileName}` })),
  }));
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  let retry = false;
  const finalize = vi.spyOn(studioApi, 'finalize').mockImplementation(async (_albumId, { fileName }) => {
    if (fileName === 'retry.jpg' && !retry) throw new ApiError(429, { message: 'Thử lại sau' });
    if (fileName === 'pending.jpg') await hold;
    const saved = fake.state.albums.get('a1')!;
    const photo = { ...studioPhoto(saved.photos.length + 1, { fileName }), thumbUrl: '/thumb.webp', previewUrl: '/preview.webp' };
    saved.photos.push(photo);
    saved.photoCount = saved.photos.length;
    return photo;
  });
  renderApp('/studio/albums/a1?tab=upload');
  const picker = await screen.findByLabelText('Chọn ảnh từ máy');
  const files = ['done.jpg', 'retry.jpg', 'pending.jpg'].map((name) => new File(['photo'], name, { type: 'image/jpeg' }));
  fireEvent.change(picker, { target: { files } });
  await screen.findByRole('button', { name: 'Thử lại 1 ảnh lỗi' });
  await screen.findByText('Xong', { exact: true });
  expect(screen.getByText('Đang xử lý ảnh…')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: /^Ảnh$/ }));
  fireEvent.click(screen.getByRole('tab', { name: 'Upload' }));
  expect(screen.queryByText('done.jpg', { exact: true })).not.toBeInTheDocument();
  expect(screen.getByText('retry.jpg', { exact: true })).toBeInTheDocument();
  expect(screen.getByText('pending.jpg', { exact: true })).toBeInTheDocument();
  expect(screen.getByText('Đang xử lý ảnh…')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'Cài đặt' }));
  await act(async () => { release(); await hold; });
  await waitFor(() => expect(fake.state.albums.get('a1')?.photos).toHaveLength(2));
  fireEvent.click(screen.getByRole('tab', { name: 'Upload' }));
  expect(screen.queryByText('pending.jpg', { exact: true })).not.toBeInTheDocument();
  expect(screen.getByText('retry.jpg', { exact: true })).toBeInTheDocument();
  retry = true;
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại 1 ảnh lỗi' }));
  await screen.findByText('Xong 1/1');
  fireEvent.click(screen.getByRole('tab', { name: /^Ảnh$/ }));
  fireEvent.click(screen.getByRole('tab', { name: 'Upload' }));
  expect(screen.queryByText('Xong 1/1')).not.toBeInTheDocument();
  expect(fake.state.albums.get('a1')?.photos.map((p) => p.fileName).sort()).toEqual(['done.jpg', 'pending.jpg', 'retry.jpg']);
  expect(finalize).toHaveBeenCalledTimes(4);
  expect(xhrPut).toHaveBeenCalledTimes(3);
  expect(fake.calls.filter(({ method }) => method === 'DELETE')).toHaveLength(0);
});

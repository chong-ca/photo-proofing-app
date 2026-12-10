import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DriveImportJob } from '@trap-anh/shared';
import { album } from '../test/fake-studio-api';
import { ToastProvider } from '../ui/toast';
import { UploadPanel } from './UploadPanel';
import { useUploader } from './use-uploader';

const folderId = '46a7cf7d-dab5-41dc-8f1d-aebe0aeed2c7';
const detail = album('a1', { folders: [
  { id: folderId, name: 'Ảnh chính', sortOrder: 0 },
  { id: '46a7cf7d-dab5-41dc-8f1d-aebe0aeed2c8', name: 'Ảnh gốc', sortOrder: 1 },
] });
const path = '/api/albums/a1/drive-imports';
const link = 'https://drive.google.com/drive/folders/shared_album';
const job: DriveImportJob = {
  id: '46a7cf7d-dab5-41dc-8f1d-aebe0aeed2c9',
  folderId,
  sourceName: 'Folder Drive',
  status: 'PREVIEW',
  items: [{ id: '46a7cf7d-dab5-41dc-8f1d-aebe0aeed2d0', fileName: 'ảnh.jpg', status: 'PENDING', message: null }],
};

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Panel() {
    const uploader = useUploader(detail.id);
    return <UploadPanel album={detail} uploader={uploader} />;
  }
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider><Panel /></ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('Nhập từ Google Drive', () => {
  it('xem trước, kiểm tra lại khi link đổi và phục hồi tiến độ sau khi mở lại', async () => {
    let current: DriveImportJob | null = null;
    const mock = vi.fn<typeof fetch>((input, init) => {
      if (input === `${path}/preview`) {
        expect(init?.body).toBe(JSON.stringify({ url: link, folderId }));
        current = job;
        return Promise.resolve(Response.json(job));
      }
      if (input === `${path}/${job.id}/confirm`) {
        current = { ...job, status: 'RUNNING' };
        return Promise.resolve(Response.json(current));
      }
      return Promise.resolve(Response.json({ enabled: true, job: current }));
    });
    vi.stubGlobal('fetch', mock);

    const view = renderPanel();
    expect(screen.queryByRole('combobox', { name: 'Thư mục' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Tên thư mục mới')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nhập từ Google Drive' }));
    const field = await screen.findByLabelText('Link ảnh hoặc thư mục Google Drive');
    fireEvent.change(field, { target: { value: link } });
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra link' }));
    const start = await screen.findByRole('button', { name: 'Nhập 1 ảnh' });
    expect(screen.getByText('Folder Drive', { exact: true })).toBeInTheDocument();
    fireEvent.change(field, { target: { value: `${link}2` } });
    expect(start).toBeDisabled();
    fireEvent.change(field, { target: { value: link } });
    fireEvent.click(start);
    await screen.findByRole('progressbar', { name: 'Tiến độ nhập từ Google Drive' });

    view.unmount();
    renderPanel();
    await screen.findByRole('progressbar', { name: 'Tiến độ nhập từ Google Drive' });
    current = { ...job, status: 'DONE', items: job.items.map((item) => ({ ...item, status: 'IMPORTED' })) };
    await waitFor(() => expect(screen.getByText('1 ảnh đã nhập')).toBeInTheDocument(), { timeout: 4_000 });
  });

  it('hiện nút Drive cạnh tải từ máy và giải thích khi server chưa bật', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ enabled: false, job: null }))));
    renderPanel();
    expect(screen.getByLabelText('Chọn ảnh từ máy')).toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: 'Nhập từ Google Drive' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await screen.findByText(/Server chưa bật nhập từ Google Drive/);
    expect(screen.queryByRole('button', { name: 'Kiểm tra link' })).not.toBeInTheDocument();
  });

  it('cho thử lại khi API đang chạy chưa có route Drive', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ message: 'Not found' }, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ enabled: true, job: null }));
    vi.stubGlobal('fetch', fetchMock);
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Nhập từ Google Drive' }));
    await screen.findByText(/Bản API đang chạy chưa có tính năng/);
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra lại' }));
    await screen.findByLabelText('Link ảnh hoặc thư mục Google Drive');
  });
});

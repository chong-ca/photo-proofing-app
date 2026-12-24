import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { studioApi } from '../api/studio';
import { ApiError } from '../api/http';
import { studioPhoto } from '../test/fake-studio-api';
import { useUploader } from './use-uploader';
import { FINALIZE_ONLY_CONCURRENCY, xhrPut } from './upload-queue';
import type * as UploadQueue from './upload-queue';

vi.mock('./upload-queue', async (importOriginal) => {
  const actual = await importOriginal<typeof UploadQueue>();
  return { ...actual, xhrPut: vi.fn(() => Promise.resolve()) };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(xhrPut).mockClear();
});

describe('retry upload giữ đúng file và đích đã chọn', () => {
  it('thử lại sau 429, không upload lần hai và không enqueue đúp', async () => {
    const presign = vi.spyOn(studioApi, 'presign').mockResolvedValue({ uploads: [
      { fileName: 'a.jpg', key: 'key/a', url: 'https://storage.test/a' },
    ] });
    const finalize = vi.spyOn(studioApi, 'finalize')
      .mockRejectedValueOnce(new ApiError(429, { message: 'Thử lại sau' }))
      .mockResolvedValue({ ...studioPhoto(1), thumbUrl: '/thumb.webp', previewUrl: '/preview.webp' });
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useUploader('album-1'), { wrapper });
    act(() => { result.current.add([new File(['photo'], 'a.jpg', { type: 'image/jpeg' })], { kind: 'ORIGINAL', folderId: 'folder-old' }); });
    await waitFor(() => expect(result.current.items[0]).toMatchObject({ status: 'error', retryable: true, uploadedKey: 'key/a' }));
    const failed = result.current.items[0]!;
    act(() => {
      result.current.retry(failed);
      result.current.retry(failed);
    });
    await waitFor(() => expect(result.current.items[0]?.status).toBe('done'));
    expect(presign).toHaveBeenCalledTimes(1);
    expect(xhrPut).toHaveBeenCalledTimes(1);
    expect(finalize).toHaveBeenCalledTimes(2);
    expect(finalize).toHaveBeenLastCalledWith('album-1', { kind: 'ORIGINAL', folderId: 'folder-old', key: 'key/a', fileName: 'a.jpg' });
  });
  it('retryMany dùng chung pool, giữ folder/key, bỏ qua file không retryable và chặn bấm đúp', async () => {
    const presign = vi.spyOn(studioApi, 'presign').mockImplementation((_albumId, body) => Promise.resolve({
      uploads: body.files.map(({ fileName }) => ({ fileName, key: `key/${fileName}`, url: `https://storage.test/${fileName}` })),
    }));
    const saved = { ...studioPhoto(1), thumbUrl: '/thumb.webp', previewUrl: '/preview.webp' };
    let retrying = false;
    let active = 0;
    let peak = 0;
    const finalize = vi.spyOn(studioApi, 'finalize').mockImplementation(async () => {
      if (!retrying) throw new ApiError(429, { message: 'Thử lại sau' });
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      active--;
      return saved;
    });
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useUploader('album-1'), { wrapper });
    const total = FINALIZE_ONLY_CONCURRENCY + 2;
    act(() => {
      // Một ảnh ở mỗi folder: từng transport riêng nhưng vẫn dùng chung pool retry.
      for (let i = 0; i < total; i++) {
        result.current.add([new File(['photo'], `${i}.jpg`, { type: 'image/jpeg' })], { kind: 'ORIGINAL', folderId: `folder-${i}` });
      }
      result.current.add([new File(['bad'], 'bad.txt', { type: 'text/plain' })], { kind: 'ORIGINAL', folderId: 'folder-0' });
    });
    await waitFor(() => expect(result.current.items.filter((item) => item.retryable)).toHaveLength(total));
    const failed = result.current.items;
    retrying = true;
    act(() => {
      result.current.retryMany(failed);
      result.current.retryMany(failed);
    });
    await waitFor(() => expect(result.current.items.filter((item) => item.status === 'done')).toHaveLength(total));
    expect(peak).toBe(FINALIZE_ONLY_CONCURRENCY);
    expect(presign).toHaveBeenCalledTimes(total);
    expect(xhrPut).toHaveBeenCalledTimes(total);
    expect(finalize).toHaveBeenCalledTimes(total * 2);
    expect(result.current.items.at(-1)?.status).toBe('error');
    for (let i = 0; i < total; i++) {
      expect(finalize).toHaveBeenCalledWith('album-1', { kind: 'ORIGINAL', folderId: `folder-${i}`, key: `key/${i}.jpg`, fileName: `${i}.jpg` });
    }
  });

});

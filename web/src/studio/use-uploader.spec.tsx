import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { studioApi } from '../api/studio';
import { ApiError } from '../api/http';
import { studioPhoto } from '../test/fake-studio-api';
import { useUploader } from './use-uploader';
import { xhrPut } from './upload-queue';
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
});

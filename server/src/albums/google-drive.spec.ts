import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_UPLOAD_BYTES } from '@trap-anh/shared';
import type { Env } from '../config/env.js';
import { GoogleDrive } from './google-drive.js';

const drive = new GoogleDrive({ GOOGLE_DRIVE_API_KEY: 'test-key' } as Env);
const folder = { id: 'shared_folder', name: 'Ảnh', mimeType: 'application/vnd.google-apps.folder' };
const jpeg = { id: 'a', name: 'a.jpg', mimeType: 'image/jpeg', size: '3', resourceKey: 'file_key' };

afterEach(() => vi.unstubAllGlobals());

describe('Drive API v3', () => {
  it('liệt kê các trang con trực tiếp và chuyển resource key của thư mục cùng từng ảnh', async () => {
    const fetchDrive = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(folder))
      .mockResolvedValueOnce(Response.json({ files: [], nextPageToken: 'p2' }))
      .mockResolvedValueOnce(Response.json({ files: [jpeg], nextPageToken: 'p3' }))
      .mockResolvedValueOnce(Response.json({ files: [jpeg, { ...jpeg, id: 'b', resourceKey: undefined }] }));
    vi.stubGlobal('fetch', fetchDrive);
    const result = await drive.inspect('https://drive.google.com/drive/u/0/folders/shared_folder?resourcekey=folder_key');

    expect(result.files.map(({ id, resourceKeys }) => ({ id, resourceKeys }))).toEqual([
      { id: 'a', resourceKeys: 'shared_folder/folder_key,a/file_key' },
      { id: 'b', resourceKeys: 'shared_folder/folder_key' },
    ]);
    expect(fetchDrive.mock.calls[0]?.[1]?.headers).toEqual({ 'X-Goog-Drive-Resource-Keys': 'shared_folder/folder_key' });
    for (const [url] of fetchDrive.mock.calls.slice(1)) {
      expect(url).toBeInstanceOf(URL);
      const endpoint = url as URL;
      expect(endpoint.origin + endpoint.pathname).toBe('https://www.googleapis.com/drive/v3/files');
      expect(endpoint.searchParams.get('q')).toBe("'shared_folder' in parents and trashed = false");
      expect(endpoint.searchParams.get('supportsAllDrives')).toBe('true');
      expect(endpoint.searchParams.get('includeItemsFromAllDrives')).toBe('true');
      expect(endpoint.searchParams.get('key')).toBe('test-key');
    }
    expect((fetchDrive.mock.calls[2]?.[0] as URL).searchParams.get('pageToken')).toBe('p2');
  });

  it.each([
    'http://drive.google.com/drive/folders/shared_folder',
    'https://drive.google.com.example/drive/folders/shared_folder',
    'https://other.test/a',
    'https://drive.google.com/open?id=a%27or%20true',
    'https://drive.google.com/file/d/a/view?resourcekey=a%0Ab',
  ])('từ chối link không hợp lệ %s', async (link) => {
    const fetchDrive = vi.fn();
    vi.stubGlobal('fetch', fetchDrive);
    await expect(drive.inspect(link)).rejects.toThrow();
    expect(fetchDrive).not.toHaveBeenCalled();
  });

  it('đọc link ảnh và báo quyền download Google từ chối', async () => {
    const fetchDrive = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(jpeg))
      .mockResolvedValueOnce(Response.json({}, { status: 403 }));
    vi.stubGlobal('fetch', fetchDrive);

    expect((await drive.inspect('https://drive.google.com/file/d/a/view')).files[0]?.name).toBe('a.jpg');
    await expect(drive.download({ driveId: 'a', resourceKeys: 'a/file_key' })).rejects.toThrow('từ chối truy cập');
  });

  it('tải media từ host Google được phép và không chuyển resource key hoặc API key', async () => {
    const fetchDrive = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: 'https://drive.usercontent.google.com/download?token=media' } }))
      .mockResolvedValueOnce(new Response('abc'));
    vi.stubGlobal('fetch', fetchDrive);
    expect(await drive.download({ driveId: 'a', resourceKeys: 'a/file_key' })).toEqual(Buffer.from('abc'));
    const [url, init] = fetchDrive.mock.calls[1] ?? [];
    expect((url as URL).searchParams.has('key')).toBe(false);
    expect(init?.headers).toBeUndefined();
  });

  it('từ chối chuyển hướng ngoài Google', async () => {
    const fetchDrive = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { Location: 'https://example.org/media' } }),
    );
    vi.stubGlobal('fetch', fetchDrive);
    await expect(drive.download({ driveId: 'a', resourceKeys: null })).rejects.toThrow();
    expect(fetchDrive).toHaveBeenCalledTimes(1);
  });

  it('ngắt khi số byte thực vượt quá 50MB dù phản hồi thiếu Content-Length', async () => {
    const cancel = vi.fn();
    const chunk = new Uint8Array(MAX_UPLOAD_BYTES / 2);
    const stream = new ReadableStream<Uint8Array>({
      pull: (controller) => controller.enqueue(chunk),
      cancel,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(stream)));
    await expect(drive.download({ driveId: 'a', resourceKeys: null })).rejects.toThrow('50MB');
    expect(cancel).toHaveBeenCalledOnce();
  });
});

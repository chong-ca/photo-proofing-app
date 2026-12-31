import { describe, expect, it, vi } from 'vitest';
import { EDITED_MATCH_REQUIRED, MAX_UPLOAD_BYTES } from '@trap-anh/shared';
import { ApiError } from '../api/http';
import { normalizeImageFile, PutError, runUploads, validateFile, type UploadItem, type UploadTransport } from './upload-queue';

const file = (name: string, type = 'image/jpeg', size = 10) => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};
const item = (name: string): UploadItem => ({ id: name, file: file(name), status: 'queued', progress: 0, error: null });

function transport(over: Partial<UploadTransport> = {}): UploadTransport {
  return {
    presign: vi.fn((files: File[]) => Promise.resolve(files.map((f) => ({ key: `k/${f.name}`, url: `u/${f.name}` })))),
    put: vi.fn((_u: string, _f: File, onProgress: (r: number) => void) => {
      onProgress(0.5);
      return Promise.resolve();
    }),
    finalize: vi.fn(() => Promise.resolve()),
    ...over,
  };
}

function collect() {
  const state = new Map<string, Partial<UploadItem>>();
  return {
    state,
    onUpdate: (id: string, patch: Partial<UploadItem>) => state.set(id, { ...state.get(id), ...patch }),
  };
}

describe('validateFile', () => {
  it.each([
    [file('a.jpg'), null],
    [file('a.png', 'image/png'), null],
    [file('a.gif', 'image/gif'), 'Chỉ nhận ảnh JPEG, PNG, WebP hoặc HEIC/HEIF'],
    [file('a.heic', 'image/heic'), null],
    [file('a.heif', 'image/heif'), null],
    [file('a.jpg', 'image/jpeg', 0), 'File rỗng'],
    [file('a.jpg', 'image/jpeg', MAX_UPLOAD_BYTES), null],
    [file('a.jpg', 'image/jpeg', MAX_UPLOAD_BYTES + 1), 'Ảnh vượt quá 50MB'],
  ])('%s → %s', (f, expected) => {
    expect(validateFile(f)).toBe(expected);
  });
});

describe('normalizeImageFile', () => {
  it.each([
    ['IMG_0001.HEIC', '', 'image/heic'],
    ['IMG_0001.heif', 'application/octet-stream', 'image/heif'],
    ['IMG_0001.JPEG', '', 'image/jpeg'],
    ['IMG_0001.jpg', 'image/gif', 'image/gif'],
  ])('giữ tên và nội dung, bổ sung định dạng khi bị thiếu (%s, %s)', async (name, reported, expected) => {
    const original = new File(['photo'], name, { type: reported, lastModified: 1 });
    const normalized = normalizeImageFile(original);
    expect(normalized).toMatchObject({ name, type: expected, size: original.size, lastModified: original.lastModified });
    expect(await normalized.arrayBuffer()).toEqual(await original.arrayBuffer());
  });
});

describe('runUploads', () => {
  it('upload hết, gọi đủ 3 bước, báo tiến độ', async () => {
    const t = transport();
    const { state, onUpdate } = collect();
    await runUploads([item('a.jpg'), item('b.jpg')], t, { onUpdate });
    expect(state.get('a.jpg')).toMatchObject({ status: 'done', progress: 1 });
    expect(t.finalize).toHaveBeenCalledWith('k/b.jpg', 'b.jpg');
  });

  it('không chạy quá số luồng cho phép', async () => {
    let running = 0;
    let peak = 0;
    const t = transport({
      put: async () => {
        running++;
        peak = Math.max(peak, running);
        await new Promise((r) => setTimeout(r, 5));
        running--;
      },
    });
    const { onUpdate } = collect();
    await runUploads(Array.from({ length: 7 }, (_, i) => item(`${i}.jpg`)), t, { onUpdate, concurrency: 3 });
    expect(peak).toBe(3);
  });

  it('xin link theo lô và ghép đúng file kể cả tên trùng', async () => {
    const photos = Array.from({ length: 56 }, (_, index) => ({ ...item('a.jpg'), id: String(index) }));
    const links = photos.map(({ id }) => ({ key: `k/${id}`, url: `u/${id}` }));
    let offset = 0;
    const presign = vi.fn((files: File[]) => {
      const result = links.slice(offset, offset + files.length);
      offset += files.length;
      return Promise.resolve(result);
    });
    const t = transport({ presign });
    await runUploads(photos, t, collect());
    expect(presign.mock.calls.map(([files]) => files.length)).toEqual([12, 12, 12, 12, 8]);
    for (const [index, photo] of photos.entries()) {
      expect(t.put).toHaveBeenCalledWith(links[index]?.url, photo.file, expect.any(Function));
    }
  });

  it('thu nhỏ trước khi xin link: link và PUT dùng file đã thu nhỏ, tên file giữ nguyên', async () => {
    const small = new Map<File, File>();
    const prepare = vi.fn((f: File) => {
      const result = file(f.name, 'image/jpeg', 3);
      small.set(f, result);
      return Promise.resolve(result);
    });
    const photos = Array.from({ length: 14 }, (_, i) => item(`${i}.jpg`));
    const t = transport({ prepare });
    await runUploads(photos, t, collect());
    const signed = vi.mocked(t.presign).mock.calls.flatMap(([files]) => files);
    expect(signed).toEqual(photos.map((p) => small.get(p.file)));
    expect(new Set(vi.mocked(t.put).mock.calls.map(([, f]) => f))).toEqual(new Set(small.values()));
    expect(prepare).toHaveBeenCalledTimes(14);
    expect(t.finalize).toHaveBeenCalledWith('k/13.jpg', '13.jpg');
  });

  it('PUT lỗi rồi thử lại không thu nhỏ lần hai; chỉ finalize lại thì không thu nhỏ', async () => {
    const prepare = vi.fn((f: File) => Promise.resolve(f));
    const put = vi.fn<UploadTransport['put']>().mockRejectedValueOnce(new PutError(503)).mockResolvedValue();
    await runUploads([item('a.jpg'), { ...item('b.jpg'), uploadedKey: 'k/b.jpg' }], transport({ prepare, put }), { ...collect(), retryDelayMs: 0 });
    expect(put).toHaveBeenCalledTimes(2);
    expect(prepare).toHaveBeenCalledTimes(1);
  });

  it('không thu nhỏ trước quá xa: chỉ lô đang chạy và lô kế tiếp', async () => {
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => { release = resolve; });
    const prepare = vi.fn((f: File) => Promise.resolve(f));
    const run = runUploads(Array.from({ length: 40 }, (_, i) => item(`${i}.jpg`)), transport({ prepare, put: () => blocked }), collect());
    await new Promise((r) => setTimeout(r, 20));
    expect(prepare).toHaveBeenCalledTimes(24);
    release();
    await run;
    expect(prepare).toHaveBeenCalledTimes(40);
  });

  it('lô bị từ chối vẫn xin lại riêng để ảnh hợp lệ tải lên', async () => {
    const presign = vi.fn<UploadTransport['presign']>()
      .mockRejectedValueOnce(new ApiError(400, { message: 'Tên file không hợp lệ' }))
      .mockImplementation((files) => files[0]?.name === 'bad.jpg'
        ? Promise.reject(new ApiError(400, { message: 'Tên file không hợp lệ' }))
        : Promise.resolve([{ key: 'k/good.jpg', url: 'u/good.jpg' }]));
    const { state, onUpdate } = collect();
    await runUploads([item('bad.jpg'), item('good.jpg')], transport({ presign }), { onUpdate });
    expect(state.get('bad.jpg')).toMatchObject({ status: 'error', error: 'Tên file không hợp lệ' });
    expect(state.get('good.jpg')).toMatchObject({ status: 'done' });
  });

  it('lỗi mạng / 5xx thì thử lại rồi thành công', async () => {
    const put = vi
      .fn<UploadTransport['put']>()
      .mockRejectedValueOnce(new PutError(0))
      .mockRejectedValueOnce(new PutError(503))
      .mockResolvedValue();
    const { state, onUpdate } = collect();
    await runUploads([item('a.jpg')], transport({ put }), { onUpdate, retryDelayMs: 0 });
    expect(put).toHaveBeenCalledTimes(3);
    expect(state.get('a.jpg')?.status).toBe('done');
  });

  it('hết số lần thử thì báo lỗi, ảnh khác vẫn chạy tiếp', async () => {
    const finalize = vi.fn((key: string) => (key.includes('bad') ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve()));
    const { state, onUpdate } = collect();
    await runUploads([item('bad.jpg'), item('ok.jpg')], transport({ finalize }), { onUpdate, retryDelayMs: 0, retries: 1 });
    expect(state.get('bad.jpg')).toMatchObject({ status: 'error', error: 'Mất kết nối, thử lại sau' });
    expect(state.get('ok.jpg')?.status).toBe('done');
  });

  it('finalize lỗi mạng không PUT lại ảnh đã gửi; thử tay dùng cùng key', async () => {
    const t = transport({ finalize: vi.fn().mockRejectedValue(new TypeError('offline')) });
    const queued = item('a.jpg');
    const { state, onUpdate } = collect();
    await runUploads([queued], t, { onUpdate, retries: 1, retryDelayMs: 0 });
    expect(t.presign).toHaveBeenCalledTimes(1);
    expect(t.put).toHaveBeenCalledTimes(1);
    expect(t.finalize).toHaveBeenCalledTimes(2);
    expect(state.get(queued.id)).toMatchObject({ status: 'error', retryable: true, uploadedKey: 'k/a.jpg' });
    vi.mocked(t.finalize).mockResolvedValue(undefined);
    await runUploads([{ ...queued, ...state.get(queued.id), status: 'queued' }], t, { onUpdate });
    expect(t.presign).toHaveBeenCalledTimes(1);
    expect(t.put).toHaveBeenCalledTimes(1);
    expect(t.finalize).toHaveBeenLastCalledWith('k/a.jpg', 'a.jpg');
    expect(state.get(queued.id)).toMatchObject({ status: 'done', uploadedKey: undefined });
  });

  it('429 để người dùng thử lại sau, không tự gửi liên tục', async () => {
    const finalize = vi.fn().mockRejectedValue(new ApiError(429, { message: 'Thử lại sau' }));
    const { state, onUpdate } = collect();
    await runUploads([item('a.jpg')], transport({ finalize }), { onUpdate, retryDelayMs: 0 });
    expect(finalize).toHaveBeenCalledTimes(1);
    expect(state.get('a.jpg')).toMatchObject({ status: 'error', retryable: true });
  });

  it('lỗi 4xx (trùng tên, file hỏng) không thử lại, hiện đúng thông báo server', async () => {
    const finalize = vi.fn(() => Promise.reject(new ApiError(409, { message: 'Thư mục đã có ảnh tên "a.jpg"' })));
    const { state, onUpdate } = collect();
    await runUploads([item('a.jpg')], transport({ finalize }), { onUpdate, retryDelayMs: 0 });
    expect(finalize).toHaveBeenCalledTimes(1);
    expect(state.get('a.jpg')).toMatchObject({ status: 'error', retryable: false, error: 'Thư mục đã có ảnh tên "a.jpg"' });
  });

  it('chuyển file sang chờ ghép thủ công nếu server báo tên không còn khớp duy nhất', async () => {
    const error = new ApiError(409, { message: 'Có nhiều ảnh gốc cùng tên', reason: EDITED_MATCH_REQUIRED });
    const finalize = vi.fn().mockRejectedValue(error);
    const { state, onUpdate } = collect();
    await runUploads([item('a.jpg')], transport({ finalize }), { onUpdate, retryDelayMs: 0 });
    expect(finalize).toHaveBeenCalledTimes(1);
    expect(state.get('a.jpg')).toMatchObject({ status: 'needs-match', error: error.message });
  });

  it('bỏ qua ảnh không ở trạng thái chờ (đã xong hoặc lỗi kiểm tra trước)', async () => {
    const t = transport();
    const { onUpdate } = collect();
    await runUploads([{ ...item('done.jpg'), status: 'done' }, { ...item('bad.jpg'), status: 'error' }], t, { onUpdate });
    expect(t.presign).not.toHaveBeenCalled();
  });
});

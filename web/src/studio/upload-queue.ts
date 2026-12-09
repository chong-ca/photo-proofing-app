import { ALLOWED_IMAGE_TYPES, MAX_UPLOAD_BYTES } from '@trap-anh/shared';
import { ApiError } from '../api/http';

export type UploadStatus = 'queued' | 'uploading' | 'done' | 'error';

export interface UploadItem {
  id: string;
  file: File;
  status: UploadStatus;
  /** 0..1 phần đã gửi lên kho. */
  progress: number;
  error: string | null;
}

/** Ba bước upload một ảnh; tách ra để test hàng đợi mà không cần mạng thật. */
export interface UploadTransport {
  presign: (file: File) => Promise<{ key: string; url: string }>;
  put: (url: string, file: File, onProgress: (ratio: number) => void) => Promise<void>;
  finalize: (key: string, fileName: string) => Promise<void>;
}

export class PutError extends Error {
  constructor(readonly status: number) {
    super(`Upload lên kho lỗi ${status}`);
  }
}

const ALLOWED = new Set<string>(ALLOWED_IMAGE_TYPES);

/** Kiểm trước ở máy: khỏi tốn một lượt presign + upload 50MB chỉ để server từ chối. */
export function validateFile(file: File): string | null {
  if (!ALLOWED.has(file.type)) return 'Chỉ nhận ảnh JPEG, PNG hoặc WebP';
  if (file.size === 0) return 'File rỗng';
  if (file.size > MAX_UPLOAD_BYTES) return 'Ảnh vượt quá 50MB';
  return null;
}

function isRetryable(err: unknown): boolean {
  if (err instanceof ApiError) return err.status >= 500;
  if (err instanceof PutError) return err.status >= 500 || err.status === 0;
  // fetch ném TypeError khi mất mạng.
  return err instanceof TypeError;
}

function messageOf(err: unknown): string {
  if (err instanceof ApiError) return err.body.message;
  if (err instanceof PutError) return 'Không gửi được ảnh lên kho lưu trữ';
  return 'Mất kết nối, thử lại sau';
}

interface RunOptions {
  concurrency?: number;
  retries?: number;
  onUpdate: (id: string, patch: Partial<UploadItem>) => void;
  /** Chờ giữa các lần thử lại; test truyền 0. */
  retryDelayMs?: number;
}

/** Chạy hàng đợi: tối đa `concurrency` ảnh cùng lúc, lỗi mạng/5xx thử lại, lỗi 4xx dừng ngay. */
export async function runUploads(items: UploadItem[], transport: UploadTransport, opts: RunOptions): Promise<void> {
  const { concurrency = 3, retries = 2, onUpdate, retryDelayMs = 1000 } = opts;
  const queue = items.filter((i) => i.status === 'queued');

  const uploadOne = async (item: UploadItem) => {
    for (let attempt = 0; ; attempt++) {
      try {
        onUpdate(item.id, { status: 'uploading', progress: 0, error: null });
        const { key, url } = await transport.presign(item.file);
        await transport.put(url, item.file, (progress) => onUpdate(item.id, { progress }));
        await transport.finalize(key, item.file.name);
        onUpdate(item.id, { status: 'done', progress: 1 });
        return;
      } catch (err) {
        if (attempt < retries && isRetryable(err)) {
          await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
          continue;
        }
        onUpdate(item.id, { status: 'error', error: messageOf(err) });
        return;
      }
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await uploadOne(next);
  });
  await Promise.all(workers);
}

/** PUT bằng XHR vì fetch chưa báo được tiến độ upload. */
export function xhrPut(url: string, file: File, onProgress: (ratio: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new PutError(xhr.status)));
    xhr.onerror = () => reject(new PutError(0));
    xhr.send(file);
  });
}

import { ALLOWED_IMAGE_TYPES, ALLOWED_IMAGE_TYPES_MESSAGE, EDITED_MATCH_REQUIRED, MAX_FILES_PER_PRESIGN, MAX_UPLOAD_BYTES } from '@trap-anh/shared';
import { ApiError } from '../api/http.js';

export type UploadStatus = 'needs-match' | 'queued' | 'uploading' | 'processing' | 'done' | 'error';

export interface UploadItem {
  id: string;
  file: File;
  status: UploadStatus;
  /** 0..1 phần đã gửi lên kho. */
  progress: number;
  error: string | null;
  /** Chỉ có với lỗi tạm thời; để người dùng thử lại mà không chọn lại file. */
  retryable?: boolean;
  /** PUT đã xong: finalize lại đúng key, tránh upload trùng khi phản hồi bị mất. */
  uploadedKey?: string | undefined;
}

interface UploadLink {
  key: string;
  url: string;
}

/** Ba bước upload một ảnh; tách ra để test hàng đợi mà không cần mạng thật. */
export interface UploadTransport {
  /** Chạy trước khi xin link vì link khoá đúng dung lượng file sẽ gửi. */
  prepare?: (file: File) => Promise<File>;
  presign: (files: File[]) => Promise<UploadLink[]>;
  put: (url: string, file: File, onProgress: (ratio: number) => void) => Promise<void>;
  finalize: (key: string, fileName: string) => Promise<void>;
}

export class PutError extends Error {
  constructor(readonly status: number) {
    super(`Upload lên kho lỗi ${status}`);
  }
}

const ALLOWED = new Set<string>(ALLOWED_IMAGE_TYPES);
const TYPE_BY_EXTENSION = new Map([
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
  ['heic', 'image/heic'],
  ['heif', 'image/heif'],
]);
export const IMAGE_PICKER_ACCEPT = [...ALLOWED_IMAGE_TYPES, ...Array.from(TYPE_BY_EXTENSION.keys(), (ext) => `.${ext}`)].join(',');
const PRESIGN_BATCH_SIZE = Math.min(12, MAX_FILES_PER_PRESIGN);
// Link trên server có hạn 15 phút. Chừa thời gian cho ảnh lớn và mạng chậm.
const PRESIGN_REUSE_MS = 12 * 60 * 1000;

/** Một số bộ chọn file trên điện thoại chỉ trả tên file. Server vẫn kiểm tra nội dung ảnh. */
export function normalizeImageFile(file: File): File {
  if (file.type && file.type !== 'application/octet-stream') return file;
  const extension = /\.([^.]+)$/.exec(file.name.toLowerCase())?.[1];
  const type = extension && TYPE_BY_EXTENSION.get(extension);
  return type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}

/** Kiểm trước ở máy: khỏi tốn một lượt presign + upload 50MB chỉ để server từ chối. */
export function validateFile(file: File): string | null {
  if (!ALLOWED.has(file.type)) return ALLOWED_IMAGE_TYPES_MESSAGE;
  if (file.size === 0) return 'File rỗng';
  if (file.size > MAX_UPLOAD_BYTES) return 'Ảnh vượt quá 50MB';
  return null;
}

function isRetryable(err: unknown): boolean {
  if (err instanceof ApiError) return err.status >= 500 || err.status === 408;
  if (err instanceof PutError) return err.status >= 500 || err.status === 0;
  // fetch ném TypeError khi mất mạng.
  return err instanceof TypeError;
}

function messageOf(err: unknown): string {
  if (err instanceof ApiError) return err.body.message;
  if (err instanceof PutError) return 'Không gửi được ảnh lên kho lưu trữ';
  return 'Mất kết nối, thử lại sau';
}

// Benchmark local: 5 workers saturate mixed PUT + finalize; finalize-only needs 3
// to match the server's INGEST_CONCURRENCY without adding requests waiting in the backend.
export const UPLOAD_CONCURRENCY = 5;
export const FINALIZE_ONLY_CONCURRENCY = 3;

export interface UploadBatch {
  items: UploadItem[];
  transport: UploadTransport;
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
  await runUploadBatches([{ items, transport }], opts);
}

/** Một pool dùng chung cho mọi đích upload; cache presign riêng cho từng đích. */
export async function runUploadBatches(batches: UploadBatch[], opts: RunOptions): Promise<void> {
  const hasPut = batches.some(({ items }) => items.some((item) => item.status === 'queued' && !item.uploadedKey));
  const { concurrency = hasPut ? UPLOAD_CONCURRENCY : FINALIZE_ONLY_CONCURRENCY, retries = 2, onUpdate, retryDelayMs = 1000 } = opts;
  const jobs = batches.flatMap(({ items, transport }) => {
    const queue = items.filter((i) => i.status === 'queued');
    const needPut = queue.filter((item) => !item.uploadedKey);
    const putIndexes = new Map(needPut.map((item, index) => [item.id, index]));
    const prepared = new Map<string, Promise<File>>();
    const signedBatches = new Map<number, Promise<{ links: UploadLink[]; requestedAt: number } | null>>();

    function prepare(item: UploadItem): Promise<File> {
      let pending = prepared.get(item.id);
      if (!pending) {
        pending = transport.prepare?.(item.file) ?? Promise.resolve(item.file);
        prepared.set(item.id, pending);
      }
      return pending;
    }

    async function presignedLink(index: number) {
      const start = index - (index % PRESIGN_BATCH_SIZE);
      let pending = signedBatches.get(start);
      if (!pending) {
        const batch = needPut.slice(start, start + PRESIGN_BATCH_SIZE);
        if (batch.length === 1) return undefined;
        pending = Promise.all(batch.map(prepare))
          .then(async (files) => {
            // Chuẩn bị sẵn lô kế tiếp trong lúc lô này đang gửi, để đường truyền không phải chờ.
            for (const next of needPut.slice(start + PRESIGN_BATCH_SIZE, start + 2 * PRESIGN_BATCH_SIZE)) {
              // Lỗi được báo khi tới lượt gửi chính ảnh đó.
              prepare(next).catch(() => undefined);
            }
            const requestedAt = Date.now();
            return { links: await transport.presign(files), requestedAt };
          })
          // Một tên file lỗi hoặc lần gọi mạng lỗi không làm hỏng các ảnh còn lại trong lô.
          .catch(() => null);
        signedBatches.set(start, pending);
      }
      const batch = await pending;
      return batch && Date.now() - batch.requestedAt < PRESIGN_REUSE_MS ? batch.links[index - start] : undefined;
    }

    const uploadOne = async (item: UploadItem) => {
      let uploadedKey = item.uploadedKey;
      for (let attempt = 0; ; attempt++) {
        try {
          if (!uploadedKey) {
            onUpdate(item.id, { status: 'uploading', progress: 0, error: null, retryable: false });
            const cached = attempt === 0 ? await presignedLink(putIndexes.get(item.id)!) : undefined;
            const file = await prepare(item);
            const link = cached ?? (await transport.presign([file]))[0];
            if (!link) throw new Error('Server không cấp link upload');
            await transport.put(link.url, file, (progress) => onUpdate(item.id, { progress }));
            uploadedKey = link.key;
            prepared.delete(item.id);
          }
          onUpdate(item.id, { status: 'processing', progress: 1, error: null, retryable: false, uploadedKey });
          await transport.finalize(uploadedKey, item.file.name);
          onUpdate(item.id, { status: 'done', progress: 1, uploadedKey: undefined });
          return;
        } catch (err) {
          if (attempt < retries && isRetryable(err)) {
            await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
            continue;
          }
          const needsMatch = err instanceof ApiError && err.body.reason === EDITED_MATCH_REQUIRED;
          const retryable = !needsMatch && (isRetryable(err) || (err instanceof ApiError && err.status === 429));
          onUpdate(item.id, { status: needsMatch ? 'needs-match' : 'error', error: messageOf(err), retryable, uploadedKey: retryable ? uploadedKey : undefined });
          return;
        }
      }
    };

    return queue.map((item) => () => uploadOne(item));
  });
  const remaining = jobs.values();
  const workers = Array.from({ length: Math.min(Math.max(1, concurrency), jobs.length) }, async () => {
    for (const run of remaining) await run();
  });
  await Promise.all(workers);
}

/** PUT bằng XHR vì fetch chưa báo được tiến độ upload. */
export function xhrPut(url: string, file: File, onProgress: (ratio: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', file.type);
    // Giới hạn thời gian KHÔNG có tiến độ, không giới hạn tổng thời gian một ảnh mạng chậm.
    let idle: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(idle);
      idle = setTimeout(() => {
        reject(new PutError(0));
        xhr.abort();
      }, 90_000);
    };
    const failed = () => { clearTimeout(idle); reject(new PutError(0)); };
    xhr.upload.onprogress = (e) => {
      arm();
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      clearTimeout(idle);
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new PutError(xhr.status));
    };
    xhr.onerror = failed;
    xhr.onabort = failed;
    arm();
    try { xhr.send(file); } catch (err) { clearTimeout(idle); reject(err instanceof Error ? err : new PutError(0)); }
  });
}

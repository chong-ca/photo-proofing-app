/** Lỗi từ API, giữ nguyên status và body để màn hình quyết định cách xử lý (PIN, khai tên, khoá…). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody,
  ) {
    super(body.message);
    this.name = 'ApiError';
  }
}

export interface ApiErrorBody {
  message: string;
  pinRequired?: boolean;
  needsName?: boolean;
  retryAfterSeconds?: number;
  reason?: string;
}

const FALLBACK_MESSAGE = 'Có lỗi xảy ra, vui lòng thử lại';

interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  schema?: { parse: (data: unknown) => T };
  signal?: AbortSignal | undefined;
}

export async function api<T = void>(path: string, opts: RequestOptions<T> = {}): Promise<T> {
  const init: RequestInit = { method: opts.method ?? 'GET', credentials: 'same-origin' };
  if (opts.body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(opts.body);
  }
  if (opts.signal) init.signal = opts.signal;

  const res = await fetch(path, init);
  if (!res.ok) throw new ApiError(res.status, await readErrorBody(res));
  if (!opts.schema) return undefined as T;
  return opts.schema.parse(await res.json());
}

async function readErrorBody(res: Response): Promise<ApiErrorBody> {
  try {
    const data = (await res.json()) as Partial<ApiErrorBody> & { message?: unknown };
    // Nest trả message dạng mảng khi validate lỗi nhiều field.
    const message = Array.isArray(data.message)
      ? data.message.map(String).join('; ')
      : typeof data.message === 'string'
        ? data.message
        : FALLBACK_MESSAGE;
    return { ...data, message };
  } catch {
    return { message: FALLBACK_MESSAGE };
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.body.message;
  return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
}

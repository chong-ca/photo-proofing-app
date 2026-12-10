import type { ReadableStream } from 'node:stream/web';
import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { MAX_UPLOAD_BYTES } from '@trap-anh/shared';
import { z } from 'zod';
import { ENV, type Env } from '../config/env.js';

const API = 'https://www.googleapis.com/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const DRIVE_TOKEN = /^[a-zA-Z0-9_-]{1,256}$/;
const METADATA = 'id,name,mimeType,size,resourceKey,trashed,capabilities(canDownload)';
const MAX_FOLDER_ENTRIES = 1000;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

const fileSchema = z.object({
  id: z.string().regex(DRIVE_TOKEN),
  name: z.string(),
  mimeType: z.string(),
  size: z.string().regex(/^\d+$/).optional(),
  resourceKey: z.string().regex(DRIVE_TOKEN).optional(),
  trashed: z.boolean().optional(),
  capabilities: z.object({ canDownload: z.boolean().optional() }).optional(),
});
const listingSchema = z.object({
  nextPageToken: z.string().optional(),
  incompleteSearch: z.boolean().optional(),
  files: z.array(fileSchema).default([]),
});

export class DriveTemporaryError extends ServiceUnavailableException {
  constructor() {
    super('Google Drive tạm thời không phản hồi. Vui lòng thử lại.');
  }
}

export type DriveFile = z.infer<typeof fileSchema> & { resourceKeys: string | null };

function parseDriveLink(value: string): { id: string; resourceKey: string | null } {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException('Link Google Drive không hợp lệ');
  }
  const pathId = /^\/(?:file(?:\/u\/\d+)?\/d|drive(?:\/u\/\d+)?\/folders)\/([^/]+)(?:\/(?:view|edit))?\/?$/.exec(url.pathname)?.[1];
  const id = pathId ?? (/^\/(?:open|uc)\/?$/.test(url.pathname) ? url.searchParams.get('id') : null);
  const resourceKey = url.searchParams.get('resourcekey');
  if (url.origin !== 'https://drive.google.com' || url.username || url.password ||
      !id || !DRIVE_TOKEN.test(id) || (resourceKey !== null && !DRIVE_TOKEN.test(resourceKey))) {
    throw new BadRequestException('Cần link file hoặc thư mục từ drive.google.com');
  }
  return { id, resourceKey };
}

function resourceKeys(...files: { id: string; resourceKey?: string | null | undefined }[]): string | null {
  return files.flatMap((file) => file.resourceKey ? [`${file.id}/${file.resourceKey}`] : []).join(',') || null;
}

@Injectable()
export class GoogleDrive {
  constructor(@Inject(ENV) private readonly env: Env) {}

  get enabled(): boolean {
    return Boolean(this.env.GOOGLE_DRIVE_API_KEY);
  }

  async inspect(link: string): Promise<{ sourceName: string; files: DriveFile[] }> {
    const ref = parseDriveLink(link);
    const signal = AbortSignal.timeout(30_000);
    const source = await this.json(
      fileSchema, ref.id, { fields: METADATA, supportsAllDrives: 'true' }, resourceKeys(ref), signal,
    );
    if (source.trashed) throw new UnprocessableEntityException('File hoặc thư mục nằm trong thùng rác Google Drive');
    const parent = { id: source.id, resourceKey: source.resourceKey ?? ref.resourceKey };
    if (source.mimeType !== FOLDER) {
      return { sourceName: source.name, files: [{ ...source, resourceKeys: resourceKeys(parent) }] };
    }

    const files = new Map<string, DriveFile>();
    const seenTokens = new Set<string>();
    let pageToken: string | undefined;
    do {
      const page = await this.json(listingSchema, undefined, {
        q: `'${source.id}' in parents and trashed = false`,
        fields: `nextPageToken,incompleteSearch,files(${METADATA})`,
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
        pageSize: '100',
        ...(pageToken ? { pageToken } : {}),
      }, resourceKeys(parent), signal);
      if (page.incompleteSearch) throw new DriveTemporaryError();
      for (const file of page.files) {
        if (!file.trashed) files.set(file.id, { ...file, resourceKeys: resourceKeys(parent, file) });
      }
      pageToken = page.nextPageToken;
      if (files.size > MAX_FOLDER_ENTRIES) {
        throw new UnprocessableEntityException('Thư mục có hơn 1.000 mục. Hãy chia nhỏ thư mục và nhập từng phần.');
      }
      if (pageToken) {
        if (seenTokens.has(pageToken) || seenTokens.size >= 50) throw new DriveTemporaryError();
        seenTokens.add(pageToken);
      }
    } while (pageToken);
    return { sourceName: source.name, files: [...files.values()] };
  }

  async download(file: { driveId: string; resourceKeys: string | null }): Promise<Buffer> {
    const response = await this.request(file.driveId, { alt: 'media', supportsAllDrives: 'true' },
      file.resourceKeys, AbortSignal.timeout(90_000));
    if (Number(response.headers.get('content-length')) > MAX_UPLOAD_BYTES) {
      await response.body?.cancel().catch(() => undefined);
      throw new UnprocessableEntityException('Ảnh vượt quá 50MB');
    }
    const body = response.body as ReadableStream<Uint8Array> | null;
    const reader = body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_UPLOAD_BYTES) throw new UnprocessableEntityException('Ảnh vượt quá 50MB');
          chunks.push(value);
        }
      } catch (err) {
        await reader.cancel().catch(() => undefined);
        if (err instanceof UnprocessableEntityException) throw err;
        throw new DriveTemporaryError();
      }
    }
    if (size === 0) throw new UnprocessableEntityException('File rỗng');
    return Buffer.concat(chunks, size);
  }

  private async json<T>(schema: z.ZodType<T>, id: string | undefined, params: Record<string, string>,
    keys: string | null, signal: AbortSignal): Promise<T> {
    const response = await this.request(id, params, keys, signal);
    const parsed = schema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw new DriveTemporaryError();
    return parsed.data;
  }

  private async request(id: string | undefined, params: Record<string, string>, keys: string | null,
    signal: AbortSignal): Promise<Response> {
    const key = this.env.GOOGLE_DRIVE_API_KEY;
    if (!key) throw new ServiceUnavailableException('Chưa cấu hình nhập ảnh từ Google Drive');
    let url = new URL(id ? `${API}/${encodeURIComponent(id)}` : API);
    url.search = new URLSearchParams({ ...params, key }).toString();
    const headers = keys ? { 'X-Goog-Drive-Resource-Keys': keys } : undefined;
    let result = await this.fetch(url, signal, headers);
    // Tải media đôi khi được chuyển sang máy chủ phân phối của Google.
    for (let i = 0; params.alt === 'media' && REDIRECTS.has(result.status) && i < 3; i++) {
      const location = result.headers.get('location');
      await result.body?.cancel().catch(() => undefined);
      const target = URL.parse(location ?? '', url);
      if (!location || target?.protocol !== 'https:' || target.username || target.password || target.port ||
          !(target.hostname === 'drive.google.com' || target.hostname === 'www.googleapis.com' ||
            target.hostname === 'drive.usercontent.google.com' ||
            target.hostname.endsWith('.googleusercontent.com'))) {
        throw new DriveTemporaryError();
      }
      url = target;
      result = await this.fetch(url, signal);
    }
    if (result.ok) return result;
    const body = await result.json().catch(() => null) as { error?: { errors?: { reason?: string }[] } } | null;
    const reasons = body?.error?.errors?.map((error) => error.reason) ?? [];
    if (result.status === 429 || result.status >= 500 ||
        reasons.some((reason) => reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded')) {
      throw new DriveTemporaryError();
    }
    if (reasons.includes('downloadQuotaExceeded')) {
      throw new UnprocessableEntityException('Ảnh đã chạm giới hạn lượt tải của Google Drive. Hãy thử lại sau.');
    }
    if (result.status === 404 || result.status === 403) {
      throw new UnprocessableEntityException('Google Drive từ chối truy cập. Kiểm tra quyền chia sẻ bằng link và quyền tải xuống.');
    }
    throw new ServiceUnavailableException('Không đọc được dữ liệu từ Google Drive. Kiểm tra cấu hình Drive API.');
  }

  private async fetch(url: URL, signal: AbortSignal, headers?: Record<string, string>): Promise<Response> {
    return fetch(url, { ...(headers ? { headers } : {}), signal, redirect: 'manual' })
      .catch(() => { throw new DriveTemporaryError(); });
  }
}

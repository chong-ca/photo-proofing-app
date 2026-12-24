import 'reflect-metadata';
import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import sharp from 'sharp';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { StorageService } from '../src/storage/storage.service.js';
import { PhotoIngestService } from '../src/albums/photo-ingest.service.js';
import { originalsPrefix } from '../src/storage/storage-keys.js';
import { resetDb } from './db.js';

type HttpTarget = Parameters<typeof request>[0];

export interface TestApp {
  app: INestApplication;
  moduleRef: TestingModule;
  prisma: PrismaService;
  storage: StorageService;
  http: () => HttpTarget;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  const prisma = app.get(PrismaService);
  const storage = app.get(StorageService);
  return {
    app,
    moduleRef,
    prisma,
    storage,
    // getHttpServer() khai báo trả any; ép về kiểu supertest cần để giữ type-safety.
    http: () => app.getHttpServer() as HttpTarget,
    reset: async () => {
      await resetDb(prisma);
      await storage.deletePrefix('albums/');
      await storage.deletePrefix('studios/');
    },
    close: () => app.close(),
  };
}

let seq = 0;

/** Đăng ký một studio mới, trả cookie phiên để gắn vào request tiếp theo. */
export async function registerStudio(
  t: TestApp,
  overrides: Partial<{ studioName: string; email: string; password: string }> = {},
): Promise<{ cookie: string; userId: string; studioId: string }> {
  seq += 1;
  const res = await request(t.http())
    .post('/api/auth/register')
    .send({
      studioName: `Studio ${seq}`,
      email: `owner${seq}-${Date.now()}@test.vn`,
      password: 'mat-khau-test-123',
      ...overrides,
    })
    .expect(201);
  const cookie = sessionCookieFrom(res.headers['set-cookie']);
  const body = res.body as { id: string; studio: { id: string } };
  return { cookie, userId: body.id, studioId: body.studio.id };
}

export function sessionCookieFrom(header: unknown): string {
  const list = Array.isArray(header) ? (header as string[]) : typeof header === 'string' ? [header] : [];
  const raw = list.find((c) => c.startsWith('proofing_session='));
  if (!raw) throw new Error('Response không set cookie phiên');
  return raw.split(';')[0] ?? '';
}

// ---- Ảnh mẫu cho test upload ----

export function jpegWithExif(dateTimeOriginal: string, offset?: string): Promise<Buffer> {
  return sharp({ create: { width: 1200, height: 800, channels: 3, background: '#c08040' } })
    .jpeg()
    .withExif({ IFD2: { DateTimeOriginal: dateTimeOriginal, ...(offset ? { OffsetTimeOriginal: offset } : {}) } })
    .toBuffer();
}

export function plainPng(width = 300, height = 200): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 4, background: '#3366cc' } })
    .png()
    .toBuffer();
}

/** Ảnh lưu 1200x800 nhưng EXIF orientation = 6 (xoay 90°), hiển thị thành 800x1200. */
export function rotatedJpeg(): Promise<Buffer> {
  return sharp({ create: { width: 1200, height: 800, channels: 3, background: '#20a060' } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
}

export function gif(): Promise<Buffer> {
  return sharp({ create: { width: 20, height: 20, channels: 3, background: '#ff0000' } })
    .gif()
    .toBuffer();
}

export interface UploadedFile {
  key: string;
  fileName: string;
}

/** Presign rồi PUT thẳng lên S3 như trình duyệt sẽ làm. */
export async function uploadFile(
  t: TestApp,
  cookie: string,
  albumId: string,
  folderId: string,
  fileName: string,
  bytes: Buffer,
  contentType = 'image/jpeg',
): Promise<UploadedFile> {
  const res = await request(t.http())
    .post(`/api/albums/${albumId}/uploads`)
    .set('Cookie', cookie)
    .send({ folderId, files: [{ fileName, contentType, sizeBytes: bytes.length }] })
    .expect(200);
  const upload = (res.body as { uploads: { key: string; url: string }[] }).uploads[0];
  if (!upload) throw new Error('Presign không trả upload');
  const put = await fetch(upload.url, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: new Uint8Array(bytes),
  });
  if (!put.ok) throw new Error(`PUT lên S3 lỗi ${put.status}`);
  return { key: upload.key, fileName };
}

// ---- Album đã gửi cho khách ----

export interface SentAlbum {
  id: string;
  publicToken: string;
  folderId: string;
  photoIds: string[];
}

/**
 * Tạo album có `photoCount` ảnh thật trên kho rồi gửi cho khách (status SENT).
 * Đi qua API studio cho tạo/gửi, và qua PhotoIngestService cho ảnh để test chạy nhanh.
 */
export async function createSentAlbum(
  t: TestApp,
  cookie: string,
  opts: { photoCount?: number; body?: Record<string, unknown>; folders?: string[] } = {},
): Promise<SentAlbum> {
  const res = await request(t.http())
    .post('/api/albums')
    .set('Cookie', cookie)
    .send({ code: `C-${Math.random().toString(36).slice(2, 8)}`, title: 'Album khách', ...opts.body })
    .expect(201);
  const album = res.body as { id: string; publicToken: string; folders: { id: string }[] };
  const folderId = album.folders[0]?.id ?? '';
  const ingestion = t.app.get(PhotoIngestService);
  const png = await plainPng(64, 48);

  const photoIds: string[] = [];
  for (let i = 0; i < (opts.photoCount ?? 3); i++) {
    const fileName = `IMG_${String(i + 1).padStart(4, '0')}.png`;
    const key = `${originalsPrefix(album.id)}${fileName}`;
    await t.storage.put(key, png, 'image/png');
    const r = await ingestion.ingest({ albumId: album.id, folderId, fileName, key });
    if (r.kind !== 'created') throw new Error(`ingest ${fileName}: ${r.kind}`);
    photoIds.push(r.photo.id);
  }
  await request(t.http()).post(`/api/albums/${album.id}/send`).set('Cookie', cookie).expect(200);
  return { id: album.id, publicToken: album.publicToken, folderId, photoIds };
}

/** Một "thiết bị" khách: agent giữ cookie giữa các request, IP giả qua X-Forwarded-For. */
export function guest(t: TestApp, publicToken: string, ip = '203.0.113.10') {
  const agent = request.agent(t.http());
  const base = `/api/public/a/${publicToken}`;
  return {
    agent,
    view: () => agent.get(base).set('X-Forwarded-For', ip),
    unlock: (pin: string) => agent.post(`${base}/unlock`).set('X-Forwarded-For', ip).send({ pin }),
    join: (displayName?: string) => agent.post(`${base}/choosers`).set('X-Forwarded-For', ip).send(displayName === undefined ? {} : { displayName }),
    rename: (displayName: string) => agent.patch(`${base}/choosers/me`).set('X-Forwarded-For', ip).send({ displayName }),
    pick: (photoId: string) => agent.put(`${base}/picks/${photoId}`).set('X-Forwarded-For', ip),
    unpick: (photoId: string) => agent.delete(`${base}/picks/${photoId}`).set('X-Forwarded-For', ip),
    markPrint: (photoId: string, kind: 'gate' | 'table', selected: boolean) =>
      agent.put(`${base}/photos/${photoId}/print-pick`).set('X-Forwarded-For', ip).send({ kind, selected }),
    submit: (body?: Record<string, unknown>) => {
      const req = agent.post(`${base}/submit`).set('X-Forwarded-For', ip);
      return body ? req.send(body) : req;
    },
    comments: (photoId: string) => agent.get(`${base}/photos/${photoId}/comments`).set('X-Forwarded-For', ip),
    comment: (photoId: string, body: Record<string, unknown>) =>
      agent.post(`${base}/photos/${photoId}/comments`).set('X-Forwarded-For', ip).send(body),
    deleteComment: (commentId: string) => agent.delete(`${base}/comments/${commentId}`).set('X-Forwarded-For', ip),
    downloadPhoto: (photoId: string) =>
      agent
        .get(`${base}/photos/${photoId}/download`)
        .set('X-Forwarded-For', ip)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        }),
    download: (query: string) =>
      agent
        .get(`${base}/download?${query}`)
        .set('X-Forwarded-For', ip)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        }),
  };
}

/** Upload bản chỉnh sửa qua đúng luồng presign → PUT S3 → finalize; trả response finalize. */
export async function uploadEdited(
  t: TestApp,
  cookie: string,
  albumId: string,
  fileName: string,
  bytes: Buffer,
  folderId?: string,
) {
  const presign = await request(t.http())
    .post(`/api/albums/${albumId}/uploads`)
    .set('Cookie', cookie)
    .send({ kind: 'EDITED', ...(folderId ? { folderId } : {}), files: [{ fileName, contentType: 'image/png', sizeBytes: bytes.length }] })
    .expect(200);
  const upload = (presign.body as { uploads: { key: string; url: string }[] }).uploads[0];
  if (!upload) throw new Error('Presign không trả upload');
  const put = await fetch(upload.url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: new Uint8Array(bytes) });
  if (!put.ok) throw new Error(`PUT lên S3 lỗi ${put.status}`);
  // Trả request chưa chạy (không await) để test tự chọn mã HTTP cần kiểm.
  const req = (originalPhotoId?: string) =>
    request(t.http())
      .post(`/api/albums/${albumId}/photos`)
      .set('Cookie', cookie)
      .send({ kind: 'EDITED', key: upload.key, fileName, ...(folderId ? { folderId } : {}), ...(originalPhotoId ? { originalPhotoId } : {}) });
  return { key: upload.key, req };
}

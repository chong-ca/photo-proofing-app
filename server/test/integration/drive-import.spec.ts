import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { driveImportJobSchema, driveImportStatusSchema, publicAlbumSchema, type AlbumDetail } from '@trap-anh/shared';
import { DriveImportService } from '../../src/albums/drive-import.service.js';
import { type Env, ENV } from '../../src/config/env.js';
import { originalsPrefix, thumbKey } from '../../src/storage/storage-keys.js';
import { createTestApp, plainPng, registerStudio, type TestApp } from '../app.js';

const SOURCE = 'https://drive.google.com/drive/folders/source?resourcekey=parent_key';
const FILE = { id: 'good', name: 'good.png', mimeType: 'image/png' };
const fetchOriginal = globalThis.fetch;
let t: TestApp;
let worker: DriveImportService;
let env: Env;
let cookie: string;
let album: AlbumDetail;

function route(path = '') {
  return `/api/albums/${album.id}/drive-imports${path}`;
}

function preview(url = SOURCE) {
  return request(t.http()).post(route('/preview')).set('Cookie', cookie)
    .send({ url, folderId: album.folders[0]?.id });
}

function confirm(id: string) {
  return request(t.http()).post(route(`/${id}/confirm`)).set('Cookie', cookie);
}

function status() {
  return request(t.http()).get(route()).set('Cookie', cookie);
}

beforeAll(async () => {
  t = await createTestApp();
  env = t.app.get<Env>(ENV);
  worker = t.app.get(DriveImportService);
});
afterAll(async () => { await t.close(); });
afterEach(() => vi.unstubAllGlobals());

beforeEach(async () => {
  await t.reset();
  env.GOOGLE_DRIVE_API_KEY = 'test-drive-key';
  ({ cookie } = await registerStudio(t));
  const res = await request(t.http()).post('/api/albums').set('Cookie', cookie).send({ code: 'DRIVE', title: 'Drive' }).expect(201);
  album = res.body as AlbumDetail;
});

function mockDrive(
  media: (id: string) => Response | Promise<Response>,
  files: (typeof FILE & { capabilities?: { canDownload: boolean } })[] = [FILE],
) {
  const fetchDrive = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin !== 'https://www.googleapis.com') return fetchOriginal(input, init);
    if (url.searchParams.get('alt') === 'media') return media(url.pathname.split('/').at(-1) ?? '');
    if (url.pathname === '/drive/v3/files/source') {
      return Response.json({ id: 'source', name: 'Ảnh trên Drive', mimeType: 'application/vnd.google-apps.folder' });
    }
    if (url.pathname === '/drive/v3/files/good') return Response.json(FILE);
    return Response.json({ files });
  });
  vi.stubGlobal('fetch', fetchDrive);
  return fetchDrive;
}

describe('nhập từ Drive', () => {
  it('xem trước, xác nhận, phục hồi tiến độ và lưu ảnh cho khách kể cả khi có mục không hợp lệ', async () => {
    const png = await plainPng();
    const media = vi.fn((id: string) => new Response(id === 'good' ? new Uint8Array(png) : 'bad bytes'));
    mockDrive(media, [
      FILE,
      { id: 'duplicate', name: 'good.png', mimeType: 'image/png' },
      { id: 'broken', name: 'broken.png', mimeType: 'image/png' },
      { id: 'pdf', name: 'note.pdf', mimeType: 'application/pdf' },
      { id: 'blocked', name: 'blocked.jpg', mimeType: 'image/jpeg', capabilities: { canDownload: false } },
      { id: 'nested', name: 'sub', mimeType: 'application/vnd.google-apps.folder' },
    ]);
    const checked = driveImportJobSchema.parse((await preview().expect(200)).body);
    expect(checked.status).toBe('PREVIEW');
    expect(checked.items.map((item) => item.status)).toEqual(['PENDING', 'PENDING', 'PENDING', 'SKIPPED', 'SKIPPED', 'SKIPPED']);
    expect(media).not.toHaveBeenCalled();

    await confirm(checked.id).expect(202);
    await confirm(checked.id).expect(202);
    expect(driveImportStatusSchema.parse((await status().expect(200)).body).job?.status).toBe('RUNNING');
    await worker.processQueue();
    const { job: finished } = driveImportStatusSchema.parse((await status().expect(200)).body);
    expect(finished?.status).toBe('DONE');
    expect(finished?.items.map((item) => item.status)).toEqual(['IMPORTED', 'SKIPPED', 'FAILED', 'SKIPPED', 'SKIPPED', 'SKIPPED']);
    expect(media.mock.calls).toEqual([['good'], ['broken']]);

    const photo = await t.prisma.photo.findFirstOrThrow({ where: { albumId: album.id } });
    expect(photo).toMatchObject({ kind: 'ORIGINAL', fileName: FILE.name, width: 300, height: 200 });
    expect(await t.storage.getBytes(photo.storageKey)).toEqual(png);
    expect(await t.storage.headSize(thumbKey(album.id, photo.id, 480))).toBeGreaterThan(0);
    expect(await t.storage.headSize(thumbKey(album.id, photo.id, 1600))).toBeGreaterThan(0);
    expect(await t.storage.headSize(`${originalsPrefix(album.id)}${finished?.items[2]?.id}`)).toBeNull();
    await request(t.http()).post(`/api/albums/${album.id}/send`).set('Cookie', cookie).expect(200);
    const publicAlbum = await request(t.http()).get(`/api/public/a/${album.publicToken}`).expect(200);
    expect(publicAlbumSchema.parse(publicAlbum.body).photos).toEqual([expect.objectContaining({ id: photo.id, fileName: FILE.name })]);
    const repeated = driveImportJobSchema.parse((await preview().expect(200)).body);
    expect(repeated.items[0]).toMatchObject({ status: 'SKIPPED', message: 'Thư mục đã có ảnh cùng tên' });
  });

  it('thử lại khi Drive quá tải và tiếp tục ảnh đã lưu sau khi lượt xử lý bị gián đoạn', async () => {
    const png = await plainPng();
    const media = vi.fn()
      .mockReturnValueOnce(new Response(null, { status: 429 }))
      .mockReturnValueOnce(new Response(new Uint8Array(png)));
    mockDrive(media);
    const checked = driveImportJobSchema.parse((await preview().expect(200)).body);
    const itemId = checked.items[0]?.id ?? '';
    await confirm(checked.id).expect(202);
    await worker.processQueue();
    const pending = await t.prisma.driveImportItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(pending).toMatchObject({ status: 'PENDING', attempts: 1 });
    expect(pending.availableAt.getTime()).toBeGreaterThan(Date.now());
    await t.prisma.driveImportItem.update({ where: { id: itemId }, data: { availableAt: new Date(0) } });
    await worker.processQueue();

    await t.prisma.driveImport.update({ where: { id: checked.id }, data: { status: 'RUNNING' } });
    await t.prisma.driveImportItem.update({ where: { id: itemId }, data: { status: 'PENDING', availableAt: new Date(0) } });
    await worker.processQueue();
    expect(media).toHaveBeenCalledTimes(2);
    expect(await t.prisma.photo.count({ where: { albumId: album.id } })).toBe(1);
    expect(driveImportStatusSchema.parse((await status().expect(200)).body).job).toMatchObject({
      status: 'DONE', items: [{ status: 'IMPORTED' }],
    });
  });

  it('chặn studio khác và album bắt đầu dọn ảnh trước khi gọi Google', async () => {
    const fetchDrive = mockDrive(() => new Response());
    const other = await registerStudio(t);
    await request(t.http()).get(route()).set('Cookie', other.cookie).expect(404);
    await request(t.http()).post(route('/preview')).set('Cookie', other.cookie)
      .send({ url: SOURCE, folderId: album.folders[0]?.id }).expect(404);
    await t.prisma.album.update({ where: { id: album.id }, data: { filesPurgeStartedAt: new Date() } });
    await preview().expect(409);
    expect(fetchDrive).not.toHaveBeenCalled();
  });

  it('ẩn tính năng khi thiếu API key', async () => {
    env.GOOGLE_DRIVE_API_KEY = undefined;
    await status().expect(200, { enabled: false, job: null });
    await preview().expect(503);
  });

  it('worker ở tiến trình khác tự thấy lượt nhập mà web vừa xác nhận', async () => {
    const png = await plainPng();
    mockDrive(() => new Response(new Uint8Array(png)));
    worker.start({ idlePollMs: 1_000 });
    try {
      // Để worker xong lượt đầu và chuyển sang chờ, rồi ghi thẳng DB: không có lời gọi nào đánh thức nó.
      await new Promise((resolve) => setTimeout(resolve, 300));
      const checked = driveImportJobSchema.parse((await preview().expect(200)).body);
      await t.prisma.driveImport.update({ where: { id: checked.id }, data: { status: 'RUNNING' } });
      await vi.waitFor(async () => {
        expect(await t.prisma.driveImport.findUnique({ where: { id: checked.id } })).toMatchObject({ status: 'DONE' });
      }, { timeout: 9_000, interval: 200 });
    } finally {
      worker.onModuleDestroy();
    }
  });

  it('worker tự động nhập link một ảnh sau khi xác nhận', async () => {
    const png = await plainPng();
    const drive = mockDrive(() => new Response(new Uint8Array(png)));
    worker.start();
    try {
      const checked = driveImportJobSchema.parse((await preview('https://drive.google.com/file/d/good/view').expect(200)).body);
      await confirm(checked.id).expect(202);
      await vi.waitFor(async () => {
        expect(driveImportStatusSchema.parse((await status().expect(200)).body).job).toMatchObject({
          status: 'DONE', items: [{ status: 'IMPORTED' }],
        });
      }, { timeout: 8_000, interval: 100 });
      expect(drive).toHaveBeenCalledTimes(2);
    } finally {
      worker.onModuleDestroy();
    }
  });
});

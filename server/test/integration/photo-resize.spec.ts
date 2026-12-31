import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import exifr from 'exifr';
import request from 'supertest';
import sharp from 'sharp';
import type { AlbumDetail, Photo } from '@trap-anh/shared';
import { DriveImportService } from '../../src/albums/drive-import.service.js';
import { type Env, ENV } from '../../src/config/env.js';
import { displayKey, originalsPrefix, thumbKey } from '../../src/storage/storage-keys.js';
import { createTestApp, guest, plainPng, registerStudio, uploadEdited, uploadFile, type TestApp } from '../app.js';

const HEIC = readFileSync(new URL('../../../e2e/fixtures/IMG_0001.heic', import.meta.url));
let t: TestApp;
let cookie: string;
let album: AlbumDetail;
let folderId: string;

beforeAll(async () => { t = await createTestApp(); });
afterAll(async () => { await t.close(); });
beforeEach(async () => {
  await t.reset();
  ({ cookie } = await registerStudio(t));
  const res = await request(t.http()).post('/api/albums').set('Cookie', cookie)
    .send({ code: 'BIG', title: 'Ảnh lớn', allowDownload: true }).expect(201);
  album = res.body as AlbumDetail;
  folderId = album.folders[0]?.id ?? '';
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function bigJpeg(width = 4000, height = 2000): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#c08040' } }).jpeg({ quality: 100 }).toBuffer();
}

function finalize(key: string, fileName: string) {
  return request(t.http()).post(`/api/albums/${album.id}/photos`).set('Cookie', cookie).send({ folderId, key, fileName });
}

async function stored(photoId: string) {
  const row = await t.prisma.photo.findUniqueOrThrow({ where: { id: photoId } });
  const bytes = await t.storage.getBytes(row.storageKey);
  return { row, bytes, meta: await sharp(bytes).metadata() };
}

describe('chỉ lưu bản cạnh dài 3000px', () => {
  it('ảnh lớn: lưu bản đã xoay đúng chiều, giữ giờ chụp, bỏ GPS và xoá file gốc', async () => {
    const source = await sharp(await bigJpeg()).withExif({
      IFD0: { Orientation: '6' },
      IFD2: { DateTimeOriginal: '2026:11:25 08:30:00', OffsetTimeOriginal: '+09:00' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '10/1 46/1 0/1' },
    }).withMetadata({ orientation: 6 }).toBuffer();
    const up = await uploadFile(t, cookie, album.id, folderId, 'NTH_0001.jpg', source);
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;

    const { row, bytes, meta } = await stored(photo.id);
    expect([photo.width, photo.height]).toEqual([1500, 3000]);
    expect([meta.format, meta.width, meta.height, meta.orientation ?? 1]).toEqual(['jpeg', 1500, 3000, 1]);
    expect(photo.fileName).toBe('NTH_0001.jpg');
    expect(photo.takenAt).toBe('2026-11-24T23:30:00.000Z');
    expect(photo.sizeBytes).toBe(bytes.length);
    const exif = await exifr.parse(bytes, { reviveValues: false, gps: true }) as Record<string, unknown>;
    expect(exif.DateTimeOriginal).toBe('2026:11:25 08:30:00');
    expect(exif.GPSLatitude).toBeUndefined();
    expect(row.storageKey).toBe(displayKey(up.key));
    expect(await t.storage.headSize(up.key)).toBeNull();
    expect(await t.storage.headSize(thumbKey(album.id, photo.id, 1600))).toBeGreaterThan(0);
  });

  it('ảnh đúng 3000px giữ nguyên từng byte, 3001px thì thu nhỏ', async () => {
    const exact = await bigJpeg(3000, 1000);
    const a = await uploadFile(t, cookie, album.id, folderId, 'a.jpg', exact);
    const photo = (await finalize(a.key, a.fileName).expect(201)).body as Photo;
    expect((await stored(photo.id)).bytes.equals(exact)).toBe(true);

    const b = await uploadFile(t, cookie, album.id, folderId, 'b.jpg', await bigJpeg(3001, 1000));
    expect((await finalize(b.key, b.fileName).expect(201)).body).toMatchObject({ width: 3000 });
  });

  it('gọi lại finalize sau khi file gốc đã xoá vẫn trả đúng ảnh cũ', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.jpg', await bigJpeg());
    const first = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    expect((await finalize(up.key, up.fileName).expect(200)).body).toMatchObject({ id: first.id });
  });

  it('hai finalize song song cùng ảnh lớn chỉ ra một ảnh và ảnh đó còn trên kho', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.jpg', await bigJpeg());
    const results = await Promise.all([finalize(up.key, up.fileName), finalize(up.key, up.fileName)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await t.prisma.photo.count()).toBe(1);
    expect((await stored((results[0]?.body as Photo).id)).meta.width).toBe(3000);
  });

  it('lượt gọi lại đọc trúng lúc lượt trước vừa xoá file gốc vẫn trả ảnh đã lưu', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.jpg', await bigJpeg());
    const headSize = t.storage.headSize.bind(t.storage);
    let raced = false;
    vi.spyOn(t.storage, 'headSize').mockImplementation(async (key, signal) => {
      if (key === up.key && !raced) {
        raced = true;
        await finalize(up.key, up.fileName).expect(201);
      }
      return headSize(key, signal);
    });
    await finalize(up.key, up.fileName).expect(200);
    expect(await t.prisma.photo.count()).toBe(1);
  });

  it('trùng tên: 409 và không để lại bản nào của file mới', async () => {
    const a = await uploadFile(t, cookie, album.id, folderId, 'dup.jpg', await bigJpeg());
    const first = (await finalize(a.key, a.fileName).expect(201)).body as Photo;
    const b = await uploadFile(t, cookie, album.id, folderId, 'dup.jpg', await bigJpeg(3500, 3500));
    await finalize(b.key, b.fileName).expect(409);
    expect(await t.storage.headSize(b.key)).toBeNull();
    expect(await t.storage.headSize(displayKey(b.key))).toBeNull();
    expect((await stored(first.id)).meta.width).toBe(3000);
  });

  it('bản chỉnh sửa lớn cũng thu nhỏ; thay bản sửa thì xoá bản cũ', async () => {
    const original = await uploadFile(t, cookie, album.id, folderId, 'IMG_1.png', await plainPng(), 'image/png');
    await finalize(original.key, original.fileName).expect(201);
    const old = (await (await uploadEdited(t, cookie, album.id, 'IMG_1.png', await plainPng(3600, 300))).req().expect(201)).body as Photo;
    const { row, meta } = await stored(old.id);
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 3000, 250]);
    await (await uploadEdited(t, cookie, album.id, 'IMG_1.png', await plainPng(3300, 300))).req().expect(201);
    expect(await t.storage.headSize(row.storageKey)).toBeNull();
  });

  it('HEIC chuyển sang JPEG, giữ tên trong album; khách tải về nhận đuôi .jpg', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'IMG_0001.HEIC', HEIC, 'image/heic');
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    expect(photo.fileName).toBe('IMG_0001.HEIC');
    expect((await stored(photo.id)).meta).toMatchObject({ format: 'jpeg', width: photo.width, height: photo.height });
    expect(await t.storage.headSize(up.key)).toBeNull();

    await request(t.http()).post(`/api/albums/${album.id}/send`).set('Cookie', cookie).expect(200);
    const res = await guest(t, album.publicToken).downloadPhoto(photo.id).expect(302);
    const file = await fetch(String(res.headers.location));
    expect(file.headers.get('content-type')).toBe('image/jpeg');
    expect(file.headers.get('content-disposition')).toContain('IMG_0001.jpg');
  });

  it('ảnh Drive lớn được thu nhỏ; chạy lại lượt đã lưu không tải lần hai', async () => {
    const env = t.app.get<Env>(ENV);
    env.GOOGLE_DRIVE_API_KEY = 'test-drive-key';
    const worker = t.app.get(DriveImportService);
    const job = await t.prisma.driveImport.create({
      data: { albumId: album.id, folderId, sourceName: 'Drive', status: 'RUNNING',
        items: { create: { position: 0, fileName: 'drive.jpg', driveId: 'x', mimeType: 'image/jpeg', status: 'PENDING' } } },
      include: { items: true },
    });
    const item = job.items[0];
    if (!item) throw new Error('Thiếu ảnh Drive');
    const key = `${originalsPrefix(album.id)}${item.id}`;
    await t.storage.put(key, await bigJpeg(), 'image/jpeg');
    await worker.processQueue();
    const photo = await t.prisma.photo.findFirstOrThrow({ where: { albumId: album.id } });
    expect(photo).toMatchObject({ width: 3000, height: 1500, storageKey: displayKey(key) });

    await t.prisma.driveImport.update({ where: { id: job.id }, data: { status: 'RUNNING' } });
    await t.prisma.driveImportItem.update({ where: { id: item.id }, data: { status: 'PENDING', availableAt: new Date(0) } });
    await worker.processQueue();
    expect(await t.prisma.driveImportItem.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ status: 'IMPORTED' });
  });
});

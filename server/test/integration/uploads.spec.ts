import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { MAX_UPLOAD_BYTES, type AlbumDetail, type Photo } from '@trap-anh/shared';
import { originalsPrefix, thumbKey } from '../../src/storage/storage-keys.js';
import { INGEST_CONCURRENCY, PhotoIngestService } from '../../src/albums/photo-ingest.service.js';
import {
  createTestApp,
  gif,
  jpegWithExif,
  plainPng,
  registerStudio,
  rotatedJpeg,
  uploadFile,
  type TestApp,
} from '../app.js';

let t: TestApp;
let cookie: string;
let album: AlbumDetail;
let folderId: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  ({ cookie } = await registerStudio(t));
  const res = await request(t.http()).post('/api/albums').set('Cookie', cookie).send({ code: 'UP', title: 'Upload' }).expect(201);
  album = res.body as AlbumDetail;
  folderId = album.folders[0]?.id ?? '';
});
afterEach(() => {
  vi.restoreAllMocks();
});

function finalize(key: string, fileName: string, fid = folderId, albumId = album.id, c = cookie) {
  return request(t.http()).post(`/api/albums/${albumId}/photos`).set('Cookie', c).send({ folderId: fid, key, fileName });
}

describe('presign', () => {
  const presign = (files: unknown[], fid = folderId) =>
    request(t.http()).post(`/api/albums/${album.id}/uploads`).set('Cookie', cookie).send({ folderId: fid, files });

  it('trả URL PUT riêng cho từng file, key nằm trong album', async () => {
    const res = await presign([
      { fileName: 'a.jpg', contentType: 'image/jpeg', sizeBytes: 1000 },
      { fileName: 'b.png', contentType: 'image/png', sizeBytes: 1000 },
    ]).expect(200);
    const uploads = (res.body as { uploads: { key: string; url: string }[] }).uploads;
    expect(uploads).toHaveLength(2);
    expect(uploads[0]?.key).toMatch(new RegExp(`^albums/${album.id}/originals/.+\\.jpg$`));
    expect(uploads[1]?.key).toMatch(/\.png$/);
    expect(uploads[0]?.key).not.toBe(uploads[1]?.key);
  });

  // Kho S3 local không kiểm chữ ký nên chỉ kiểm được URL đã khoá dung lượng, chưa kiểm được việc kho từ chối.
  it('URL khoá đúng dung lượng đã khai', async () => {
    const res = await presign([{ fileName: 'a.jpg', contentType: 'image/jpeg', sizeBytes: 1000 }]).expect(200);
    const url = new URL((res.body as { uploads: { url: string }[] }).uploads[0]?.url ?? '');
    expect(url.searchParams.get('X-Amz-SignedHeaders')?.split(';')).toContain('content-length');
  });

  it('đúng 50MB được nhận', async () => {
    await presign([{ fileName: 'a.jpg', contentType: 'image/jpeg', sizeBytes: MAX_UPLOAD_BYTES }]).expect(200);
  });

  it.each([
    ['GIF', { fileName: 'a.gif', contentType: 'image/gif', sizeBytes: 1000 }],
    ['quá 50MB 1 byte', { fileName: 'a.jpg', contentType: 'image/jpeg', sizeBytes: MAX_UPLOAD_BYTES + 1 }],
    ['file 0 byte', { fileName: 'a.jpg', contentType: 'image/jpeg', sizeBytes: 0 }],
    ['tên file có dấu /', { fileName: '../a.jpg', contentType: 'image/jpeg', sizeBytes: 10 }],
    ['tên file có ký tự điều khiển', { fileName: 'a\n.jpg', contentType: 'image/jpeg', sizeBytes: 10 }],
  ])('%s trả 400', async (_, file) => {
    await presign([file]).expect(400);
  });

  it('danh sách rỗng hoặc quá 100 file trả 400', async () => {
    await presign([]).expect(400);
    const many = Array.from({ length: 101 }, (_, i) => ({ fileName: `${i}.jpg`, contentType: 'image/jpeg', sizeBytes: 10 }));
    await presign(many).expect(400);
  });

  it('thư mục thuộc album khác trả 404', async () => {
    const res = await request(t.http()).post('/api/albums').set('Cookie', cookie).send({ code: 'OTHER', title: 'x' }).expect(201);
    const otherFolder = (res.body as AlbumDetail).folders[0]?.id;
    await presign([{ fileName: 'a.jpg', contentType: 'image/jpeg', sizeBytes: 10 }], otherFolder).expect(404);
  });
});

describe('finalize', () => {
  it('JPEG có EXIF: lưu giờ chụp, kích thước, tạo thumbnail WebP', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'NTH_0001.jpg', await jpegWithExif('2026:11:25 08:30:00'));
    const res = await finalize(up.key, up.fileName).expect(201);
    const photo = res.body as Photo;

    expect(photo).toMatchObject({ fileName: 'NTH_0001.jpg', width: 1200, height: 800, kind: 'ORIGINAL' });
    expect(photo.takenAt).toBe('2026-11-25T01:30:00.000Z');
    expect(photo.sizeBytes).toBeGreaterThan(0);

    const thumb = await t.storage.getBytes(thumbKey(album.id, photo.id, 480));
    const meta = await sharp(thumb).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(480);
    // Ảnh gốc 1200px nhỏ hơn 1600: không phóng to.
    expect((await sharp(await t.storage.getBytes(thumbKey(album.id, photo.id, 1600))).metadata()).width).toBe(1200);
  });

  it('URL thumbnail trả về tải được ảnh thật', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.png', await plainPng(), 'image/png');
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    const res = await fetch(photo.thumbUrl);
    expect(res.status).toBe(200);
  });

  it('EXIF có OffsetTimeOriginal thì dùng offset đó', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'tz.jpg', await jpegWithExif('2026:11:25 08:30:00', '+09:00'));
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    expect(photo.takenAt).toBe('2026-11-24T23:30:00.000Z');
  });

  it('PNG không có EXIF thì takenAt null', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.png', await plainPng(), 'image/png');
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    expect(photo.takenAt).toBeNull();
    expect(Number.isFinite(Date.parse(photo.createdAt))).toBe(true);
  });

  it('ảnh xoay 90° (orientation 6) lưu kích thước hiển thị và thumbnail đã xoay', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'rot.jpg', await rotatedJpeg());
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    expect([photo.width, photo.height]).toEqual([800, 1200]);
    const meta = await sharp(await t.storage.getBytes(thumbKey(album.id, photo.id, 480))).metadata();
    expect(meta.height).toBeGreaterThan(meta.width ?? 0);
  });

  it('gọi lại cùng key trả 200 với cùng ảnh, không tạo bản ghi thứ hai', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.png', await plainPng(), 'image/png');
    const first = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    const again = (await finalize(up.key, up.fileName).expect(200)).body as Photo;
    expect(again.id).toBe(first.id);
    expect(await t.prisma.photo.count()).toBe(1);
  });

  it('hai request finalize cùng key chạy song song vẫn chỉ ra một ảnh', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.png', await plainPng(), 'image/png');
    const results = await Promise.all([finalize(up.key, up.fileName), finalize(up.key, up.fileName)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await t.prisma.photo.count()).toBe(1);
    expect(await t.storage.headSize(up.key)).not.toBeNull();
  });

  it('trùng tên file trong thư mục trả 409 và xoá file vừa upload', async () => {
    const a = await uploadFile(t, cookie, album.id, folderId, 'dup.png', await plainPng(), 'image/png');
    await finalize(a.key, a.fileName).expect(201);
    const b = await uploadFile(t, cookie, album.id, folderId, 'dup.png', await plainPng(10, 10), 'image/png');
    await finalize(b.key, b.fileName).expect(409);
    expect(await t.storage.headSize(b.key)).toBeNull();
    expect(await t.storage.headSize(a.key)).not.toBeNull();
  });

  it('file chữ đổi đuôi .jpg trả 422 và bị xoá khỏi kho', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'fake.jpg', Buffer.from('đây không phải ảnh'));
    await finalize(up.key, up.fileName).expect(422);
    expect(await t.storage.headSize(up.key)).toBeNull();
    expect(await t.prisma.photo.count()).toBe(0);
  });

  it('JPEG bị cắt cụt (header đúng, thân hỏng) trả 422', async () => {
    const full = await jpegWithExif('2026:11:25 08:30:00');
    const up = await uploadFile(t, cookie, album.id, folderId, 'cut.jpg', full.subarray(0, Math.floor(full.length / 2)));
    await finalize(up.key, up.fileName).expect(422);
  });

  it('ảnh rộng hơn 1600px: tạo bản 480, 960 và 1600 px giữ tỉ lệ, Studio nhận URL 960 px', async () => {
    const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#804020' } }).jpeg().toBuffer();
    const up = await uploadFile(t, cookie, album.id, folderId, 'big.jpg', big);
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    expect([photo.width, photo.height]).toEqual([3000, 2000]);

    const preview = await sharp(await t.storage.getBytes(thumbKey(album.id, photo.id, 1600))).metadata();
    expect([preview.format, preview.width, preview.height]).toEqual(['webp', 1600, 1067]);
    const thumb = await sharp(await t.storage.getBytes(thumbKey(album.id, photo.id, 480))).metadata();
    expect([thumb.format, thumb.width, thumb.height]).toEqual(['webp', 480, 320]);

    const detail = (await request(t.http()).get(`/api/albums/${album.id}`).set('Cookie', cookie).expect(200)).body as AlbumDetail;
    expect(detail.photos[0]?.mobilePreviewUrl).toEqual(photo.mobilePreviewUrl);
    expect(photo.mobilePreviewUrl).toContain('-960.webp');
    const mobile = await fetch(photo.mobilePreviewUrl ?? '');
    expect(mobile.ok).toBe(true);
    const resized = await sharp(Buffer.from(await mobile.arrayBuffer())).metadata();
    expect([resized.format, resized.width, resized.height]).toEqual(['webp', 960, 640]);
  });

  it('ảnh nhỏ hơn 480px: cả hai thumbnail giữ kích thước gốc, không phóng to', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'tiny.png', await plainPng(300, 200), 'image/png');
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    expect(photo.mobilePreviewUrl).toBeUndefined();
    expect(await t.storage.headSize(thumbKey(album.id, photo.id, 960))).toBeNull();
    for (const width of [480, 1600] as const) {
      const meta = await sharp(await t.storage.getBytes(thumbKey(album.id, photo.id, width))).metadata();
      expect([meta.width, meta.height]).toEqual([300, 200]);
    }
  });

  it('PNG nền trong suốt: thumbnail giữ kênh alpha và màu', async () => {
    const png = await sharp({ create: { width: 600, height: 400, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0.5 } } })
      .png()
      .toBuffer();
    const up = await uploadFile(t, cookie, album.id, folderId, 'alpha.png', png, 'image/png');
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;

    const { data, info } = await sharp(await t.storage.getBytes(thumbKey(album.id, photo.id, 480)))
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    const [r, g, b, alpha] = [data[0] ?? -1, data[1] ?? -1, data[2] ?? -1, data[3] ?? -1];
    expect(r).toBeGreaterThan(240);
    expect(g).toBeLessThan(15);
    expect(b).toBeLessThan(15);
    expect(Math.abs(alpha - 128)).toBeLessThanOrEqual(2);
  });

  it('ảnh xoay 90° rộng hơn 1600px: cả hai thumbnail đều đã xoay', async () => {
    const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#20a060' } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const up = await uploadFile(t, cookie, album.id, folderId, 'rot-big.jpg', big);
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    expect([photo.width, photo.height]).toEqual([2000, 3000]);
    const preview = await sharp(await t.storage.getBytes(thumbKey(album.id, photo.id, 1600))).metadata();
    expect([preview.width, preview.height]).toEqual([1600, 2400]);
    const thumb = await sharp(await t.storage.getBytes(thumbKey(album.id, photo.id, 480))).metadata();
    expect([thumb.width, thumb.height]).toEqual([480, 720]);
  });

  it('JPEG lớn bị cắt cụt trả 422, không để lại ảnh hay thumbnail', async () => {
    // Rộng hơn 2 lần thumbnail lớn nhất: bộ giải mã JPEG thu nhỏ ngay khi đọc, vẫn phải phát hiện thân file cụt.
    const noise = Buffer.alloc(3600 * 2400 * 3);
    for (let i = 0; i < noise.length; i++) noise[i] = (i * 31 + (i >> 7)) & 0xff;
    const full = await sharp(noise, { raw: { width: 3600, height: 2400, channels: 3 } }).jpeg().toBuffer();
    // Cắt gần cuối: phần lớn ảnh vẫn giải mã được.
    const up = await uploadFile(t, cookie, album.id, folderId, 'cut-big.jpg', full.subarray(0, Math.floor(full.length * 0.98)));
    await finalize(up.key, up.fileName).expect(422);
    expect(await t.prisma.photo.count({ where: { albumId: album.id } })).toBe(0);
    expect(await t.storage.headSize(up.key)).toBeNull();
  });

  it('PNG bị cắt cụt trả 422', async () => {
    const noise = Buffer.alloc(800 * 600 * 3);
    for (let i = 0; i < noise.length; i++) noise[i] = (i * 17 + (i >> 5)) & 0xff;
    const full = await sharp(noise, { raw: { width: 800, height: 600, channels: 3 } }).png().toBuffer();
    const up = await uploadFile(t, cookie, album.id, folderId, 'cut.png', full.subarray(0, Math.floor(full.length / 2)), 'image/png');
    await finalize(up.key, up.fileName).expect(422);
    expect(await t.prisma.photo.count({ where: { albumId: album.id } })).toBe(0);
  });

  it('nhiều ảnh xử lý cùng lúc: chỉ INGEST_CONCURRENCY ảnh chạy một lượt, số còn lại xếp hàng và vẫn xong', async () => {
    const ingestion = t.app.get(PhotoIngestService);
    const png = await plainPng(64, 48);
    const total = INGEST_CONCURRENCY * 3;
    const inputs = [];
    for (let i = 0; i < total; i++) {
      const fileName = `Q_${i}.png`;
      const key = `${originalsPrefix(album.id)}${fileName}`;
      await t.storage.put(key, png, 'image/png');
      inputs.push({ albumId: album.id, folderId, fileName, key });
    }

    // Đếm số ảnh đang tải file gốc về cùng lúc; tải chậm lại để các lượt chắc chắn chồng lên nhau nếu không có giới hạn.
    let loading = 0;
    let peak = 0;
    const realGetBytes = t.storage.getBytes.bind(t.storage);
    vi.spyOn(t.storage, 'getBytes').mockImplementation(async (key: string) => {
      loading += 1;
      peak = Math.max(peak, loading);
      await new Promise((resolve) => setTimeout(resolve, 60));
      try {
        return await realGetBytes(key);
      } finally {
        loading -= 1;
      }
    });

    const results = await Promise.all(inputs.map((input) => ingestion.ingest(input)));
    expect(results.map((r) => r.kind)).toEqual(Array.from({ length: total }, () => 'created'));
    expect(peak).toBe(INGEST_CONCURRENCY);
    expect(await t.prisma.photo.count({ where: { albumId: album.id } })).toBe(total);
  });

  it('một ảnh hỏng không giữ chỗ trong hàng đợi: các ảnh sau vẫn được xử lý', async () => {
    const ingestion = t.app.get(PhotoIngestService);
    const bad = [];
    for (let i = 0; i < INGEST_CONCURRENCY + 1; i++) {
      const key = `${originalsPrefix(album.id)}bad-${i}.jpg`;
      await t.storage.put(key, Buffer.from('không phải ảnh'), 'image/jpeg');
      bad.push({ albumId: album.id, folderId, fileName: `bad-${i}.jpg`, key });
    }
    const failures = await Promise.allSettled(bad.map((input) => ingestion.ingest(input)));
    expect(failures.map((f) => f.status)).toEqual(bad.map(() => 'rejected'));

    const key = `${originalsPrefix(album.id)}ok.png`;
    await t.storage.put(key, await plainPng(64, 48), 'image/png');
    const ok = await ingestion.ingest({ albumId: album.id, folderId, fileName: 'ok.png', key });
    expect(ok.kind).toBe('created');
  });

  it('GIF thật nhưng khai là JPEG trả 422', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.jpg', await gif());
    await finalize(up.key, up.fileName).expect(422);
  });

  it('file vượt 50MB trên kho (client khai gian kích thước) trả 422 và bị xoá', async () => {
    const res = await request(t.http())
      .post(`/api/albums/${album.id}/uploads`)
      .set('Cookie', cookie)
      .send({ folderId, files: [{ fileName: 'big.jpg', contentType: 'image/jpeg', sizeBytes: 1000 }] })
      .expect(200);
    const key = (res.body as { uploads: { key: string }[] }).uploads[0]?.key ?? '';
    await t.storage.put(key, Buffer.alloc(MAX_UPLOAD_BYTES + 1), 'image/jpeg');
    await finalize(key, 'big.jpg').expect(422);
    expect(await t.storage.headSize(key)).toBeNull();
  });

  it('chưa upload file mà gọi finalize trả 404', async () => {
    await finalize(`albums/${album.id}/originals/chua-co.jpg`, 'a.jpg').expect(404);
  });

  it('key của album khác hoặc có ".." trả 404, không đọc file đó', async () => {
    const other = await registerStudio(t);
    const res = await request(t.http()).post('/api/albums').set('Cookie', other.cookie).send({ code: 'O', title: 'o' }).expect(201);
    const theirAlbum = res.body as AlbumDetail;
    const theirFolder = theirAlbum.folders[0]?.id ?? '';
    const up = await uploadFile(t, other.cookie, theirAlbum.id, theirFolder, 'secret.png', await plainPng(), 'image/png');

    await finalize(up.key, 'stolen.png').expect(404);
    await finalize(`albums/${album.id}/originals/../../${theirAlbum.id}/originals/x.png`, 'x.png').expect(404);
    expect(await t.prisma.photo.count({ where: { albumId: album.id } })).toBe(0);
  });

  it('album hiển thị ảnh vừa thêm và đếm đúng', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.png', await plainPng(), 'image/png');
    await finalize(up.key, up.fileName).expect(201);
    const detail = (await request(t.http()).get(`/api/albums/${album.id}`).set('Cookie', cookie).expect(200)).body as AlbumDetail;
    expect(detail.photoCount).toBe(1);
    expect(detail.photos[0]?.fileName).toBe('a.png');
  });
});

describe('xoá ảnh và album', () => {
  it('xoá ảnh xoá cả file gốc và thumbnail; ảnh đang làm bìa thì album bỏ bìa', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.png', await plainPng(1200, 800), 'image/png');
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    await t.prisma.album.update({ where: { id: album.id }, data: { coverPhotoId: photo.id } });

    await request(t.http()).delete(`/api/albums/${album.id}/photos/${photo.id}`).set('Cookie', cookie).expect(204);

    expect(await t.storage.headSize(up.key)).toBeNull();
    expect(await t.storage.headSize(thumbKey(album.id, photo.id, 480))).toBeNull();
    expect(await t.storage.headSize(thumbKey(album.id, photo.id, 960))).toBeNull();
    expect((await t.prisma.album.findUniqueOrThrow({ where: { id: album.id } })).coverPhotoId).toBeNull();
  });

  it('xoá ảnh không thuộc album trả 404', async () => {
    await request(t.http())
      .delete(`/api/albums/${album.id}/photos/0196a1b2-0000-7000-8000-000000000000`)
      .set('Cookie', cookie)
      .expect(404);
  });

  it('xoá album dọn sạch mọi file của album trên kho', async () => {
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.png', await plainPng(), 'image/png');
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    await request(t.http()).delete(`/api/albums/${album.id}`).set('Cookie', cookie).expect(204);
    expect(await t.storage.headSize(up.key)).toBeNull();
    expect(await t.storage.headSize(thumbKey(album.id, photo.id, 1600))).toBeNull();
  });
});

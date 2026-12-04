import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { MAX_UPLOAD_BYTES, type AlbumDetail, type Photo } from '@proofing/shared';
import { thumbKey } from '../../src/storage/storage-keys.js';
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

  it('đúng 50MB được nhận', async () => {
    await presign([{ fileName: 'a.jpg', contentType: 'image/jpeg', sizeBytes: MAX_UPLOAD_BYTES }]).expect(200);
  });

  it.each([
    ['HEIC', { fileName: 'a.heic', contentType: 'image/heic', sizeBytes: 1000 }],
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
  it('JPEG có EXIF: lưu giờ chụp, kích thước, tạo 2 thumbnail webp', async () => {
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
    const up = await uploadFile(t, cookie, album.id, folderId, 'a.png', await plainPng(), 'image/png');
    const photo = (await finalize(up.key, up.fileName).expect(201)).body as Photo;
    await t.prisma.album.update({ where: { id: album.id }, data: { coverPhotoId: photo.id } });

    await request(t.http()).delete(`/api/albums/${album.id}/photos/${photo.id}`).set('Cookie', cookie).expect(204);

    expect(await t.storage.headSize(up.key)).toBeNull();
    expect(await t.storage.headSize(thumbKey(album.id, photo.id, 480))).toBeNull();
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

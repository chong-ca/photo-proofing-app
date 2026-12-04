import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { SEED_ALBUM_CODE, SEED_OWNER_EMAIL, SEED_PHOTO_COUNT, seed } from '../../prisma/seed.js';
import { thumbKey } from '../../src/storage/storage-keys.js';
import { PhotoIngestService } from '../../src/albums/photo-ingest.service.js';
import { createTestApp, type TestApp } from '../app.js';

let t: TestApp;
const OWNER_PASSWORD = 'seed-test-password';

let deps: Parameters<typeof seed>[0];

beforeAll(async () => {
  t = await createTestApp();
  deps = { prisma: t.prisma, storage: t.storage, ingestion: t.app.get(PhotoIngestService) };
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

describe('seed', () => {
  it('tạo studio, album 30 ảnh thật trên kho, có bìa và tag preset', async () => {
    const { albumId } = await seed(deps, OWNER_PASSWORD);
    const album = await t.prisma.album.findUniqueOrThrow({ where: { id: albumId } });

    expect(await t.prisma.studio.count()).toBe(1);
    expect(album.code).toBe(SEED_ALBUM_CODE);
    expect(album.coverPhotoId).not.toBeNull();
    expect(await t.prisma.tagPreset.count()).toBe(5);

    const photos = await t.prisma.photo.findMany({ where: { albumId } });
    expect(photos).toHaveLength(SEED_PHOTO_COUNT);
    for (const p of photos.slice(0, 3)) {
      expect(await t.storage.headSize(p.storageKey)).toBeGreaterThan(0);
      expect(await t.storage.headSize(thumbKey(albumId, p.id, 480))).toBeGreaterThan(0);
    }
  });

  it('giờ chụp đọc từ EXIF thật; 3 ảnh không EXIF có takenAt null', async () => {
    await seed(deps);
    expect(await t.prisma.photo.count({ where: { takenAt: null } })).toBe(3);
    const first = await t.prisma.photo.findFirstOrThrow({ where: { fileName: 'NTH_3551.jpg' } });
    expect(first.takenAt?.toISOString()).toBe('2026-11-25T01:00:00.000Z');
  });

  it('tài khoản owner đăng nhập được bằng mật khẩu truyền vào', async () => {
    await seed(deps, OWNER_PASSWORD);
    await request(t.http())
      .post('/api/auth/login')
      .send({ email: SEED_OWNER_EMAIL, password: OWNER_PASSWORD })
      .expect(200);
  });

  it('không truyền mật khẩu thì không tạo tài khoản', async () => {
    await seed(deps);
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('chạy lại không nhân bản dữ liệu, giữ nguyên publicToken và thay đổi tay', async () => {
    const first = await seed(deps, OWNER_PASSWORD);
    await t.prisma.album.update({ where: { id: first.albumId }, data: { title: 'Đã sửa tay', quota: 20 } });

    const second = await seed(deps, 'mat-khau-khac');

    expect(second).toEqual(first);
    expect(await t.prisma.photo.count()).toBe(SEED_PHOTO_COUNT);
    expect(await t.prisma.user.count()).toBe(1);
    const album = await t.prisma.album.findUniqueOrThrow({ where: { id: first.albumId } });
    expect(album).toMatchObject({ title: 'Đã sửa tay', quota: 20 });
    // Mật khẩu cũ vẫn dùng được: seed không đè tài khoản đã có.
    await request(t.http()).post('/api/auth/login').send({ email: SEED_OWNER_EMAIL, password: OWNER_PASSWORD }).expect(200);
  });

  it('bù lại ảnh đã bị xoá mà không tạo trùng ảnh còn lại', async () => {
    const { albumId } = await seed(deps);
    const victim = await t.prisma.photo.findFirstOrThrow({ where: { albumId }, orderBy: { fileName: 'desc' } });
    await t.prisma.photo.delete({ where: { id: victim.id } });

    await seed(deps);

    expect(await t.prisma.photo.count({ where: { albumId } })).toBe(SEED_PHOTO_COUNT);
  });
});

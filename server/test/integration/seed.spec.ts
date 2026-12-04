import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { SEED_ALBUM_CODE, SEED_OWNER_EMAIL, SEED_PHOTO_COUNT, SEED_SAMPLE_ALBUM_CODE, seed } from '../../prisma/seed.js';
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

describe('album mẫu từ thư mục ảnh thật', () => {
  let dir: string;
  const jpeg = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: '#c08070' } }).jpeg().toBuffer();

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'seed-sample-'));
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  async function writeSamples() {
    await writeFile(join(dir, 'B_ngang.jpg'), await jpeg(600, 400));
    await writeFile(join(dir, 'A_doc.JPG'), await jpeg(400, 600));
    await writeFile(join(dir, 'C_vuong.png'), await sharp({ create: { width: 300, height: 300, channels: 3, background: '#000' } }).png().toBuffer());
    await writeFile(join(dir, '.DS_Store'), 'rác');
    await writeFile(join(dir, 'ghi-chu.txt'), 'không phải ảnh');
  }

  const findSample = () => t.prisma.album.findFirst({ where: { code: SEED_SAMPLE_ALBUM_CODE } });
  const getSample = () => t.prisma.album.findFirstOrThrow({ where: { code: SEED_SAMPLE_ALBUM_CODE } });

  it('tạo album đang mở chọn với ảnh ngang/dọc/vuông đúng kích thước, bỏ qua file không phải ảnh', async () => {
    await writeSamples();
    const result = await seed(deps, undefined, { sampleDir: dir });

    const album = await getSample();
    expect(album).toMatchObject({ status: 'SELECTING', publicToken: result.sample?.publicToken });
    const photos = await t.prisma.photo.findMany({ where: { albumId: album.id }, orderBy: { fileName: 'asc' } });
    expect(photos.map((p) => [p.fileName, p.width, p.height])).toEqual([
      ['A_doc.JPG', 400, 600],
      ['B_ngang.jpg', 600, 400],
      ['C_vuong.png', 300, 300],
    ]);
    expect(album.coverPhotoId).toBe(photos[0]?.id);
    expect(await t.storage.headSize(thumbKey(album.id, photos[1]?.id ?? '', 480))).toBeGreaterThan(0);
    // Album demo cũ không bị ảnh hưởng.
    expect(await t.prisma.photo.count({ where: { album: { code: SEED_ALBUM_CODE } } })).toBe(SEED_PHOTO_COUNT);
  });

  it('một file ảnh hỏng: cảnh báo và bỏ qua, các ảnh còn lại vẫn vào album', async () => {
    await writeSamples();
    await writeFile(join(dir, 'D_hong.jpg'), 'không phải jpeg');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await seed(deps, undefined, { sampleDir: dir });

    const album = await getSample();
    expect(await t.prisma.photo.count({ where: { albumId: album.id } })).toBe(3);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('D_hong.jpg'));
  });

  it('chạy lại không nhân bản ảnh, giữ nguyên publicToken; thêm file mới thì bù vào', async () => {
    await writeSamples();
    const first = await seed(deps, undefined, { sampleDir: dir });
    await writeFile(join(dir, 'E_moi.jpg'), await jpeg(500, 500));

    const second = await seed(deps, undefined, { sampleDir: dir });

    expect(second.sample).toEqual(first.sample);
    const album = await getSample();
    expect(await t.prisma.photo.count({ where: { albumId: album.id } })).toBe(4);
  });

  it.each([
    ['thư mục rỗng', () => Promise.resolve(dir)],
    ['thư mục không tồn tại', () => Promise.resolve(join(dir, 'khong-co'))],
    ['chỉ có file không phải ảnh', async () => {
      await writeFile(join(dir, 'ghi-chu.txt'), 'x');
      return dir;
    }],
  ])('%s: không tạo album mẫu, album demo vẫn đủ ảnh', async (_label, makeDir) => {
    const result = await seed(deps, undefined, { sampleDir: await makeDir() });
    expect(result.sample).toBeUndefined();
    expect(await findSample()).toBeNull();
    expect(await t.prisma.photo.count()).toBe(SEED_PHOTO_COUNT);
  });

  it('không truyền sampleDir thì seed như cũ', async () => {
    const result = await seed(deps);
    expect(result.sample).toBeUndefined();
    expect(await findSample()).toBeNull();
  });
});

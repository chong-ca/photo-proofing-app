import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { S3Client, type DeleteObjectsCommand, type DeleteObjectsCommandOutput } from '@aws-sdk/client-s3';
import request from 'supertest';
import type { AlbumDetail } from '@trap-anh/shared';
import { createSentAlbum, createTestApp, guest, plainPng, registerStudio, uploadFile, type TestApp } from '../app.js';
import { AdminStudiosService } from '../../src/admin/admin-studios.service.js';
import { albumPrefix, editedPrefix, originalsPrefix, thumbKey } from '../../src/storage/storage-keys.js';
import { StoragePurgeService } from '../../src/storage/storage-purge.service.js';
import { StorageOrphanService } from '../../src/storage/storage-orphan.service.js';
import { ENV, type Env } from '../../src/config/env.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const now = new Date();
const ago = (ms: number) => new Date(now.getTime() - ms);
const oldExpiry = ago(30 * DAY);

let t: TestApp;
let purge: StoragePurgeService;
let owner: Awaited<ReturnType<typeof registerStudio>>;

beforeAll(async () => {
  t = await createTestApp();
  purge = t.app.get(StoragePurgeService);
});
beforeEach(async () => {
  await t.reset();
  owner = await registerStudio(t);
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await t?.close();
});

async function setDates(
  id: string, storageExpiresAt: Date | null = oldExpiry, updatedAt = oldExpiry, filesPurgeNoticeAt: Date | null = ago(7 * DAY),
) {
  await t.prisma.album.update({ where: { id }, data: { storageExpiresAt, updatedAt, filesPurgeNoticeAt } });
}

function getAlbum(id: string) {
  return t.prisma.album.findUniqueOrThrow({ where: { id } });
}

function editAlbum(id: string, body: Record<string, unknown>) {
  return request(t.http()).patch(`/api/albums/${id}`).set('Cookie', owner.cookie).send(body);
}

describe('dọn kho ảnh', () => {
  it.each([[true, 1], [false, 0]])('STORAGE_CLEANUP_ENABLED=%s thì start() chạy %i lượt mỗi job', (enabled, runs) => {
    const orphans = t.app.get(StorageOrphanService);
    const service = new StoragePurgeService(t.prisma, t.storage, orphans, { ...t.app.get<Env>(ENV), STORAGE_CLEANUP_ENABLED: enabled });
    const expired = vi.spyOn(service, 'run').mockResolvedValue();
    const orphaned = vi.spyOn(orphans, 'run').mockResolvedValue();
    service.start();
    service.onModuleDestroy();
    expect(expired).toHaveBeenCalledTimes(runs);
    expect(orphaned).toHaveBeenCalledTimes(runs);
  });

  it.each([
    ['quá hạn 29 ngày', ago(29 * DAY), oldExpiry, false],
    ['đúng mốc 30 ngày', oldExpiry, oldExpiry, true],
    ['không có hạn lưu trữ', null, oldExpiry, false],
    ['vừa sửa album', oldExpiry, ago(DAY), false],
  ] as const)('%s', async (_, expiry, updatedAt, eligible) => {
    const { id } = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    await setDates(id, expiry, updatedAt);
    await purge.run(now);
    const album = await getAlbum(id);
    expect(album.filesPurgeStartedAt).toEqual(eligible ? now : null);
    expect(album.filesPurgedAt).toBeNull();
    expect(album.updatedAt).toEqual(updatedAt);
  });

  it('giữ file khi studio gia hạn trước khi job đánh dấu', async () => {
    const { id } = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    const photo = await t.prisma.photo.findFirstOrThrow({ where: { albumId: id } });
    await setDates(id);
    await editAlbum(id, { storageExpiresAt: new Date(now.getTime() + DAY).toISOString() }).expect(200);
    await purge.run(now);
    await purge.run(new Date(now.getTime() + HOUR));
    expect((await getAlbum(id)).filesPurgeStartedAt).toBeNull();
    expect(await t.storage.headSize(photo.storageKey)).toBe(Number(photo.sizeBytes));
  });

  it('báo trước đủ bảy ngày kể cả album đã quá hạn lâu, riêng tư theo studio', async () => {
    const { id, publicToken } = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    await setDates(id, ago(45 * DAY), ago(45 * DAY), null);
    const keep = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    await setDates(keep.id, null, oldExpiry, null);
    await purge.run(now);
    const eligibleAt = new Date(now.getTime() + 7 * DAY);
    const status = { state: 'scheduled', eligibleAt: eligibleAt.toISOString() };
    expect(await getAlbum(id)).toMatchObject({ filesPurgeNoticeAt: now, filesPurgeStartedAt: null });
    expect((await getAlbum(keep.id)).filesPurgeNoticeAt).toBeNull();
    const list = await request(t.http()).get('/api/albums').set('Cookie', owner.cookie).expect(200);
    expect(list.body).toEqual(expect.arrayContaining([expect.objectContaining({ id, storageCleanup: status })]));
    const detail = await request(t.http()).get(`/api/albums/${id}`).set('Cookie', owner.cookie).expect(200);
    expect(detail.body).toMatchObject({ storageCleanup: status });
    expect(typeof (detail.body as AlbumDetail).coverUrl).toBe('string');
    const other = await registerStudio(t);
    await request(t.http()).get('/api/albums').set('Cookie', other.cookie).expect(200, []);
    await guest(t, publicToken).view().expect(410);
    await purge.run(new Date(eligibleAt.getTime() - 1));
    expect((await getAlbum(id)).filesPurgeStartedAt).toBeNull();
    await purge.run(eligibleAt);
    expect((await getAlbum(id)).filesPurgeStartedAt).toEqual(eligibleAt);
  });

  it('gỡ cảnh báo ngay khi studio gia hạn hoặc bỏ hạn lưu trữ', async () => {
    const { id } = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    await setDates(id, ago(25 * DAY), oldExpiry, null);
    await purge.run(now);
    const renewed = await editAlbum(id, { storageExpiresAt: new Date(now.getTime() + 90 * DAY).toISOString() }).expect(200);
    expect(renewed.body).toMatchObject({ storageCleanup: null });
    const noExpiry = await editAlbum(id, { storageExpiresAt: null }).expect(200);
    expect(noExpiry.body).toMatchObject({ storageCleanup: null });
    await purge.run(new Date(now.getTime() + 90 * DAY));
    expect((await getAlbum(id)).filesPurgeStartedAt).toBeNull();
  });

  it('chờ đủ một giờ, chỉ dọn file của album và giữ dữ liệu cho studio', async () => {
    const { id, publicToken } = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    const photo = await t.prisma.photo.findFirstOrThrow({ where: { albumId: id } });
    const customer = guest(t, publicToken);
    await customer.join('Khách').expect(201);
    await customer.pick(photo.id).expect(204);
    await customer.comment(photo.id, { body: 'Giữ bản này' }).expect(201);
    const edited = `${editedPrefix(id)}ban-sua.png`;
    const other = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    const otherPhoto = await t.prisma.photo.findFirstOrThrow({ where: { albumId: other.id } });
    await t.storage.put(edited, Buffer.from('edited'), 'image/png');

    const admin = t.app.get(AdminStudiosService);
    const initial = await admin.overview(now);
    await setDates(id);
    await purge.run(now);
    await purge.run(new Date(now.getTime() + HOUR - 1));
    expect(await t.storage.headSize(photo.storageKey)).toBe(Number(photo.sizeBytes));
    expect((await admin.overview(now)).storageBytes).toBe(initial.storageBytes);
    const inProgress = await request(t.http()).get(`/api/albums/${id}`).set('Cookie', owner.cookie).expect(200);
    expect(inProgress.body).toMatchObject({ storageCleanup: { state: 'in-progress' }, coverUrl: null });

    const afterGrace = new Date(now.getTime() + HOUR);
    await purge.run(afterGrace);
    expect((await getAlbum(id)).filesPurgedAt).toEqual(afterGrace);
    for (const key of [photo.storageKey, edited, thumbKey(id, photo.id, 480), thumbKey(id, photo.id, 1600)]) {
      expect(await t.storage.headSize(key)).toBeNull();
    }
    expect(await t.storage.headSize(otherPhoto.storageKey)).toBe(Number(otherPhoto.sizeBytes));
    expect(await t.prisma.photo.count({ where: { albumId: id } })).toBe(1);
    expect(await t.prisma.pick.count({ where: { photoId: photo.id } })).toBe(1);
    expect(await t.prisma.comment.count({ where: { photoId: photo.id } })).toBe(1);
    const purged = await request(t.http()).get(`/api/albums/${id}`).set('Cookie', owner.cookie).expect(200);
    expect(purged.body).toMatchObject({
      storageCleanup: { state: 'purged', purgedAt: afterGrace.toISOString() },
      coverUrl: null,
      photos: [{ id: photo.id, thumbUrl: null, previewUrl: null, commentCount: 1 }],
    });
    const remaining = { photoCount: initial.photoCount, storageBytes: Number(otherPhoto.sizeBytes) };
    expect(await admin.overview(now)).toMatchObject(remaining);
    expect(await admin.list(now)).toMatchObject([remaining]);
  });

  it('thử lại album lỗi, vẫn xử lý album sau trang đầu và giữ mốc hoàn tất khi chạy song song', async () => {
    const albums = await t.prisma.album.createManyAndReturn({
      data: Array.from({ length: 52 }, (_, i) => ({
        studioId: owner.studioId,
        code: `RETRY-${i}`,
        title: 'Album',
        publicToken: `purge-retry-${i}`,
        storageExpiresAt: oldExpiry,
        filesPurgeStartedAt: ago(HOUR),
      })),
      select: { id: true },
    });
    const ids = albums.map(({ id }) => id).sort();
    const first = ids[0] ?? '';
    const last = ids.at(-1) ?? '';
    const original = `${originalsPrefix(first)}original.png`;
    const thumbnail = thumbKey(first, first, 480);
    for (const key of [original, thumbnail]) await t.storage.put(key, Buffer.from('image'), 'image/png');
    const deletePrefix = t.storage.deletePrefix.bind(t.storage);
    const deletion = vi.spyOn(t.storage, 'deletePrefix').mockImplementation(async (prefix) => {
      if (prefix === albumPrefix(first)) {
        await t.storage.deleteKeys([original]);
        throw new Error('S3 xóa một phần');
      }
      await deletePrefix(prefix);
    });

    await purge.run(now);
    expect((await getAlbum(first)).filesPurgedAt).toBeNull();
    expect(await t.storage.headSize(original)).toBeNull();
    expect(await t.storage.headSize(thumbnail)).not.toBeNull();
    expect((await getAlbum(ids[50] ?? '')).filesPurgedAt).toEqual(now);
    expect((await getAlbum(last)).filesPurgedAt).toBeNull();
    expect(await t.prisma.album.count({ where: { filesPurgedAt: now } })).toBe(50);

    deletion.mockRestore();
    const next = new Date(now.getTime() + HOUR);
    const otherWorker = new StoragePurgeService(t.prisma, t.storage, t.app.get(StorageOrphanService), t.app.get<Env>(ENV));
    await Promise.all([purge.run(next), otherWorker.run(next)]);
    await purge.run(new Date(next.getTime() + HOUR));
    expect((await getAlbum(first)).filesPurgedAt).toEqual(next);
    expect((await getAlbum(last)).filesPurgedAt).toEqual(next);
    expect(await t.storage.headSize(thumbnail)).toBeNull();
  });

  it('sau khi đánh dấu, chặn đổi hạn và upload, vẫn sửa được tên và trả 410 cho khách', async () => {
    const { id, folderId, publicToken } = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    const uploaded = await uploadFile(t, owner.cookie, id, folderId, 'anh.png', await plainPng(), 'image/png');
    await setDates(id);
    await purge.run(now);
    await editAlbum(id, { storageExpiresAt: null }).expect(409);
    await editAlbum(id, { storageExpiresAt: new Date(now.getTime() + DAY).toISOString() }).expect(409);
    await editAlbum(id, { title: 'Tên mới', storageExpiresAt: oldExpiry.toISOString() }).expect(200);
    expect((await getAlbum(id)).title).toBe('Tên mới');
    await request(t.http()).post(`/api/albums/${id}/uploads`).set('Cookie', owner.cookie)
      .send({ folderId, files: [{ fileName: 'anh.png', contentType: 'image/png', sizeBytes: 100 }] }).expect(409);
    await request(t.http()).post(`/api/albums/${id}/photos`).set('Cookie', owner.cookie)
      .send({ ...uploaded, folderId }).expect(409);
    await guest(t, publicToken).view().expect(410);
  });

  it('S3 trả lỗi theo từng object dù lệnh xoá không bị reject', async () => {
    const s3: { send(command: DeleteObjectsCommand): Promise<DeleteObjectsCommandOutput> } = S3Client.prototype;
    vi.spyOn(s3, 'send').mockResolvedValueOnce({
      $metadata: { httpStatusCode: 200 },
      Errors: [{ Key: 'albums/album/originals/anh.png', Code: 'AccessDenied' }],
    });
    await expect(t.storage.deleteKeys(['albums/album/originals/anh.png'])).rejects.toThrow('AccessDenied');
  });

  it('gia hạn bị từ chối nếu job đánh dấu giữa lúc đọc và ghi album', async () => {
    const { id, photoIds } = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    await setDates(id);
    const update = t.prisma.album.update.bind(t.prisma.album);
    vi.spyOn(t.prisma.album, 'update').mockImplementationOnce((args) => {
      // Prisma chỉ chạy lời gọi update sau khi chờ job đánh dấu.
      return purge.run(now).then(() => update(args)) as ReturnType<typeof update>;
    });
    await editAlbum(id, {
      storageExpiresAt: new Date(now.getTime() + DAY).toISOString(),
      coverPhotoId: photoIds[0],
    }).expect(409);
    expect(await getAlbum(id)).toMatchObject({ storageExpiresAt: oldExpiry, filesPurgeStartedAt: now });
  });

  it('không trả URL nếu album bị đánh dấu trong lúc ký', async () => {
    const { id, folderId } = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    await setDates(id);
    const sign = t.storage.presignPut.bind(t.storage);
    vi.spyOn(t.storage, 'presignPut').mockImplementationOnce(async (...args) => {
      await purge.run(now);
      return sign(...args);
    });
    await request(t.http()).post(`/api/albums/${id}/uploads`).set('Cookie', owner.cookie)
      .send({ folderId, files: [{ fileName: 'anh.png', contentType: 'image/png', sizeBytes: 100 }] }).expect(409);
  });

  it('finalize đang xử lý file kiểm tra lại dấu dọn trước khi tạo ảnh', async () => {
    const { id, folderId } = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
    const uploaded = await uploadFile(t, owner.cookie, id, folderId, 'anh.png', await plainPng(), 'image/png');
    await setDates(id);
    const getBytes = t.storage.getBytes.bind(t.storage);
    vi.spyOn(t.storage, 'getBytes').mockImplementationOnce(async (key) => {
      await purge.run(now);
      return getBytes(key);
    });
    await request(t.http()).post(`/api/albums/${id}/photos`).set('Cookie', owner.cookie)
      .send({ ...uploaded, folderId }).expect(409);
    expect(await t.prisma.photo.count({ where: { albumId: id } })).toBe(1);
  });
});

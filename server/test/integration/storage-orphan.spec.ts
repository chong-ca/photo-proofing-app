import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createSentAlbum, createTestApp, plainPng, registerStudio, uploadEdited, uploadFile, type TestApp } from '../app.js';
import { albumPrefix, editedPrefix, originalsPrefix, thumbKey } from '../../src/storage/storage-keys.js';
import { StorageOrphanService } from '../../src/storage/storage-orphan.service.js';
import { ENV, type Env } from '../../src/config/env.js';

const LATER = 25 * 60 * 60 * 1000;
const later = () => new Date(Date.now() + LATER);
let t: TestApp;
let sweep: StorageOrphanService;
let owner: Awaited<ReturnType<typeof registerStudio>>;

beforeAll(async () => {
  t = await createTestApp();
  sweep = t.app.get(StorageOrphanService);
});
beforeEach(async () => {
  await t.reset();
  owner = await registerStudio(t);
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await t?.close();
});

it('dọn file cũ của album đã xoá và upload thiếu finalize, giữ file đang dùng và file mới', async () => {
  const live = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
  const doomed = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
  const existing = await t.prisma.photo.findFirstOrThrow({ where: { albumId: live.id } });
  const deletedAlbumPhoto = await t.prisma.photo.findFirstOrThrow({ where: { albumId: doomed.id } });
  const { key: editedKey, req } = await uploadEdited(t, owner.cookie, live.id, existing.fileName, await plainPng());
  await req().expect(201);
  const edited = await t.prisma.photo.findUniqueOrThrow({ where: { storageKey: editedKey } });
  const unfinished = await uploadFile(t, owner.cookie, live.id, live.folderId, 'unfinished.png', await plainPng(), 'image/png');
  const looseEdit = `${editedPrefix(live.id)}unfinished.png`;
  const looseThumbnail = thumbKey(live.id, randomUUID(), 960);
  const activeCover = `${albumPrefix(live.id)}covers/${randomUUID()}.webp`;
  const oldCover = `${albumPrefix(live.id)}covers/${randomUUID()}.webp`;
  const logo = `studios/${owner.studioId}/logo.png`;
  for (const key of [looseEdit, looseThumbnail, activeCover, oldCover, logo]) await t.storage.put(key, Buffer.from('img'), 'image/png');
  await t.prisma.album.update({ where: { id: live.id }, data: { coverKey: activeCover } });

  const prefixDelete = vi.spyOn(t.storage, 'deletePrefix').mockRejectedValueOnce(new Error('S3 lỗi khi xoá album'));
  await request(t.http()).delete(`/api/albums/${doomed.id}`).set('Cookie', owner.cookie).expect(204);
  prefixDelete.mockRestore();

  const orphaned = [deletedAlbumPhoto.storageKey, thumbKey(doomed.id, deletedAlbumPhoto.id, 480), unfinished.key, looseEdit, looseThumbnail, oldCover];
  await sweep.run();
  for (const key of orphaned) expect(await t.storage.headSize(key)).not.toBeNull();
  await sweep.run(later());
  for (const key of orphaned) expect(await t.storage.headSize(key)).toBeNull();
  for (const key of [existing.storageKey, editedKey, thumbKey(live.id, existing.id, 480), thumbKey(live.id, edited.id, 1600), activeCover, logo]) {
    expect(await t.storage.headSize(key)).not.toBeNull();
  }
});

it('vượt ngưỡng thì không xoá file nào và ghi log lỗi, đúng ngưỡng thì vẫn dọn', async () => {
  // Giả lập DB bị khôi phục về bản cũ: file còn trên kho nhưng DB không biết hai album này.
  const keys = [randomUUID(), randomUUID()].flatMap((albumId) =>
    ['a.jpg', 'b.jpg'].map((name) => `${originalsPrefix(albumId)}${name}`));
  for (const key of keys) await t.storage.put(key, Buffer.from('img'), 'image/jpeg');
  const env = t.app.get<Env>(ENV);
  const withLimit = (limit: number) =>
    new StorageOrphanService(t.prisma, t.storage, { ...env, STORAGE_ORPHAN_MAX_DELETE: limit });
  const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

  await withLimit(3).run(later());
  for (const key of keys) expect(await t.storage.headSize(key)).not.toBeNull();
  expect(error).toHaveBeenCalledWith(expect.stringContaining('STORAGE_ORPHAN_MAX_DELETE'));

  error.mockClear();
  await withLimit(4).run(later());
  for (const key of keys) expect(await t.storage.headSize(key)).toBeNull();
  expect(error).not.toHaveBeenCalled();
});

it('cộng dồn file qua nhiều trang trước khi so với ngưỡng', async () => {
  const keys = ['a.jpg', 'b.jpg'].map((name) => `${originalsPrefix(randomUUID())}${name}`);
  for (const key of keys) await t.storage.put(key, Buffer.from('img'), 'image/jpeg');
  const lastModified = new Date();
  vi.spyOn(t.storage, 'listObjects')
    .mockResolvedValueOnce({ objects: [{ key: keys[0] ?? '', lastModified }], nextToken: 'trang-2' })
    .mockResolvedValueOnce({ objects: [{ key: keys[1] ?? '', lastModified }], nextToken: undefined });
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

  await new StorageOrphanService(t.prisma, t.storage, { ...t.app.get<Env>(ENV), STORAGE_ORPHAN_MAX_DELETE: 1 }).run(later());
  for (const key of keys) expect(await t.storage.headSize(key)).not.toBeNull();
});

it('dọn lượt PUT về muộn sau khi album đã dọn, thử lại lỗi và tiếp tục với album khác', async () => {
  const purged = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
  const photo = await t.prisma.photo.findFirstOrThrow({ where: { albumId: purged.id } });
  await t.prisma.album.update({
    where: { id: purged.id },
    data: { filesPurgeStartedAt: new Date(), filesPurgedAt: new Date() },
  });
  const other = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
  const key = `${originalsPrefix(other.id)}lingering.png`;
  await t.storage.put(key, Buffer.from('img'), 'image/png');
  const deleteKeys = t.storage.deleteKeys.bind(t.storage);
  const deletion = vi.spyOn(t.storage, 'deleteKeys').mockImplementation((keys, signal) =>
    keys.includes(photo.storageKey) ? Promise.reject(new Error('S3 lỗi')) : deleteKeys(keys, signal),
  );

  await sweep.run(later());
  expect(await t.storage.headSize(photo.storageKey)).not.toBeNull();
  expect(await t.storage.headSize(key)).toBeNull();
  deletion.mockRestore();
  await sweep.run(later());
  expect(await t.storage.headSize(photo.storageKey)).toBeNull();
  expect(await t.prisma.photo.count({ where: { albumId: purged.id } })).toBe(1);
});

it('finalize bản sửa bị dọn trong lúc đọc file trả 404 và giữ bản sửa cũ', async () => {
  const live = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
  const original = await t.prisma.photo.findFirstOrThrow({ where: { albumId: live.id } });
  const old = await uploadEdited(t, owner.cookie, live.id, original.fileName, await plainPng());
  await old.req().expect(201);
  const fresh = await uploadEdited(t, owner.cookie, live.id, original.fileName, await plainPng());
  const getBytes = t.storage.getBytes.bind(t.storage);
  vi.spyOn(t.storage, 'getBytes').mockImplementationOnce(async (key) => {
    const bytes = await getBytes(key);
    await sweep.run(later());
    return bytes;
  });

  await fresh.req().expect(404);
  expect(await t.storage.headSize(fresh.key)).toBeNull();
  expect(await t.storage.headSize(old.key)).not.toBeNull();
  expect(await t.prisma.photo.findUnique({ where: { pairedPhotoId: original.id } })).toMatchObject({ storageKey: old.key });
});

it('bỏ qua album đang finalize, rồi giữ file vừa có bản ghi', async () => {
  const live = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
  const uploaded = await uploadFile(t, owner.cookie, live.id, live.folderId, 'concurrent.png', await plainPng(), 'image/png');
  let signalWriting!: () => void;
  let resume!: () => void;
  const writing = new Promise<void>((resolve) => { signalWriting = resolve; });
  const resumed = new Promise<void>((resolve) => { resume = resolve; });
  const put = t.storage.put.bind(t.storage);
  vi.spyOn(t.storage, 'put').mockImplementationOnce(async (...args) => {
    signalWriting();
    await resumed;
    return put(...args);
  });
  const finalize = request(t.http()).post(`/api/albums/${live.id}/photos`).set('Cookie', owner.cookie)
    .send({ ...uploaded, folderId: live.folderId }).then((res) => res.status);

  try {
    await Promise.race([writing, finalize.then((status) => { throw new Error(`Finalize kết thúc sớm: ${status}`); })]);
    await sweep.run(later());
  } finally {
    resume();
    expect(await finalize).toBe(201);
  }
  await sweep.run(later());
  expect(await t.storage.headSize(uploaded.key)).not.toBeNull();
});

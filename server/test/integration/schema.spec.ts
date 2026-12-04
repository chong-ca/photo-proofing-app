import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { createTestPrisma, resetDb } from '../db.js';

const prisma: PrismaClient = createTestPrisma();

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetDb(prisma);
});

async function makeStudio(slug = `s-${randomUUID()}`) {
  return prisma.studio.create({ data: { slug, name: 'Studio' } });
}

async function makeAlbum(studioId: string, code = `A-${randomUUID()}`) {
  return prisma.album.create({
    data: { studioId, code, title: 'Album', publicToken: randomUUID() },
  });
}

async function makeFolder(albumId: string, name = 'Folder') {
  return prisma.folder.create({ data: { albumId, name } });
}

async function makePhoto(
  albumId: string,
  folderId: string,
  fileName = `${randomUUID()}.jpg`,
  kind: 'ORIGINAL' | 'EDITED' = 'ORIGINAL',
) {
  return prisma.photo.create({
    data: {
      albumId,
      folderId,
      fileName,
      kind,
      storageKey: `k/${randomUUID()}`,
      width: 6000,
      height: 4000,
      sizeBytes: 12_000_000n,
    },
  });
}

async function makeFixture() {
  const studio = await makeStudio();
  const album = await makeAlbum(studio.id);
  const folder = await makeFolder(album.id);
  const photo = await makePhoto(album.id, folder.id, 'NTH_0001.jpg');
  const chooser = await prisma.chooser.create({
    data: { albumId: album.id, displayName: 'Cô dâu', deviceTokenHash: randomUUID() },
  });
  return { studio, album, folder, photo, chooser };
}

describe('pick', () => {
  it('cùng người chọn lại cùng ảnh bị chặn bởi khoá chính (P2002)', async () => {
    const { photo, chooser } = await makeFixture();
    await prisma.pick.create({ data: { chooserId: chooser.id, photoId: photo.id } });
    await expect(
      prisma.pick.create({ data: { chooserId: chooser.id, photoId: photo.id } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('hai người khác nhau chọn cùng một ảnh là hợp lệ', async () => {
    const { album, photo, chooser } = await makeFixture();
    const mom = await prisma.chooser.create({
      data: { albumId: album.id, displayName: 'Mẹ', deviceTokenHash: randomUUID() },
    });
    await prisma.pick.create({ data: { chooserId: chooser.id, photoId: photo.id } });
    await prisma.pick.create({ data: { chooserId: mom.id, photoId: photo.id } });
    expect(await prisma.pick.count({ where: { photoId: photo.id } })).toBe(2);
  });
});

describe('photo', () => {
  it('trùng tên file trong cùng folder và cùng loại bị chặn', async () => {
    const { album, folder } = await makeFixture();
    await expect(makePhoto(album.id, folder.id, 'NTH_0001.jpg')).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('cùng tên file ở folder khác là hợp lệ', async () => {
    const { album } = await makeFixture();
    const other = await makeFolder(album.id, 'Folder 2');
    await expect(makePhoto(album.id, other.id, 'NTH_0001.jpg')).resolves.toBeDefined();
  });

  it('bản EDITED được trùng tên với bản ORIGINAL trong cùng folder', async () => {
    const { album, folder } = await makeFixture();
    await expect(makePhoto(album.id, folder.id, 'NTH_0001.jpg', 'EDITED')).resolves.toBeDefined();
  });

  it('kích thước bằng 0 bị CHECK chặn', async () => {
    const { album, folder } = await makeFixture();
    await expect(
      prisma.photo.create({
        data: {
          albumId: album.id,
          folderId: folder.id,
          fileName: 'x.jpg',
          storageKey: 'k/x',
          width: 0,
          height: 4000,
          sizeBytes: 1n,
        },
      }),
    ).rejects.toThrow(/photo_dimensions_positive/);
  });

  it('ảnh không được ghép cặp với chính nó', async () => {
    const { photo } = await makeFixture();
    await expect(
      prisma.photo.update({ where: { id: photo.id }, data: { pairedPhotoId: photo.id } }),
    ).rejects.toThrow(/photo_not_paired_with_itself/);
  });

  it('một bản gốc chỉ ghép được với một bản chỉnh', async () => {
    const { album, folder, photo } = await makeFixture();
    const edited1 = await makePhoto(album.id, folder.id, 'e1.jpg', 'EDITED');
    const edited2 = await makePhoto(album.id, folder.id, 'e2.jpg', 'EDITED');
    await prisma.photo.update({ where: { id: edited1.id }, data: { pairedPhotoId: photo.id } });
    await expect(
      prisma.photo.update({ where: { id: edited2.id }, data: { pairedPhotoId: photo.id } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('xoá ảnh đang làm bìa thì album về không có bìa, album không bị xoá', async () => {
    const { album, photo } = await makeFixture();
    await prisma.album.update({ where: { id: album.id }, data: { coverPhotoId: photo.id } });
    await prisma.photo.delete({ where: { id: photo.id } });
    const after = await prisma.album.findUniqueOrThrow({ where: { id: album.id } });
    expect(after.coverPhotoId).toBeNull();
  });
});

describe('comment', () => {
  it('chooser góp ý bằng chữ là hợp lệ', async () => {
    const { photo, chooser } = await makeFixture();
    const c = await prisma.comment.create({
      data: { photoId: photo.id, chooserId: chooser.id, body: 'Làm mịn da', tags: ['Làm mịn da'] },
    });
    expect(c.tags).toEqual(['Làm mịn da']);
  });

  it('chỉ có hình vẽ, không có chữ là hợp lệ', async () => {
    const { photo, chooser } = await makeFixture();
    await expect(
      prisma.comment.create({
        data: { photoId: photo.id, chooserId: chooser.id, drawing: [[{ x: 0.1, y: 0.2 }]] },
      }),
    ).resolves.toBeDefined();
  });

  it('không có tác giả bị CHECK chặn', async () => {
    const { photo } = await makeFixture();
    await expect(
      prisma.comment.create({ data: { photoId: photo.id, body: 'x' } }),
    ).rejects.toThrow(/comment_exactly_one_author/);
  });

  it('có cả hai tác giả bị CHECK chặn', async () => {
    const { studio, photo, chooser } = await makeFixture();
    const user = await prisma.user.create({
      data: { studioId: studio.id, email: `${randomUUID()}@x.vn`, passwordHash: 'h' },
    });
    await expect(
      prisma.comment.create({
        data: { photoId: photo.id, chooserId: chooser.id, userId: user.id, body: 'x' },
      }),
    ).rejects.toThrow(/comment_exactly_one_author/);
  });

  it('không có chữ lẫn hình vẽ bị CHECK chặn', async () => {
    const { photo, chooser } = await makeFixture();
    await expect(
      prisma.comment.create({ data: { photoId: photo.id, chooserId: chooser.id } }),
    ).rejects.toThrow(/comment_has_content/);
  });

  it('chỉ có tag là đủ nội dung; mảng tag rỗng thì không', async () => {
    const { photo, chooser } = await makeFixture();
    await prisma.comment.create({ data: { photoId: photo.id, chooserId: chooser.id, tags: ['Xoá phông'] } });
    await expect(
      prisma.comment.create({ data: { photoId: photo.id, chooserId: chooser.id, tags: [] } }),
    ).rejects.toThrow(/comment_has_content/);
  });
});

describe('album', () => {
  it('quota = 0 bị CHECK chặn, quota null (không giới hạn) hợp lệ', async () => {
    const studio = await makeStudio();
    const album = await makeAlbum(studio.id);
    expect(album.quota).toBeNull();
    await expect(
      prisma.album.update({ where: { id: album.id }, data: { quota: 0 } }),
    ).rejects.toThrow(/album_quota_positive/);
  });

  it('mã album trùng trong cùng studio bị chặn, khác studio thì hợp lệ', async () => {
    const a = await makeStudio();
    const b = await makeStudio();
    await makeAlbum(a.id, 'DH-01');
    await expect(makeAlbum(a.id, 'DH-01')).rejects.toMatchObject({ code: 'P2002' });
    await expect(makeAlbum(b.id, 'DH-01')).resolves.toBeDefined();
  });

  it('publicToken là duy nhất trên toàn hệ thống', async () => {
    const studio = await makeStudio();
    await prisma.album.create({
      data: { studioId: studio.id, code: 'A', title: 't', publicToken: 'same' },
    });
    await expect(
      prisma.album.create({ data: { studioId: studio.id, code: 'B', title: 't', publicToken: 'same' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('tên người chọn trùng trong cùng album bị chặn', async () => {
    const { album } = await makeFixture();
    await expect(
      prisma.chooser.create({
        data: { albumId: album.id, displayName: 'Cô dâu', deviceTokenHash: randomUUID() },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});

describe('xoá theo chuỗi', () => {
  it('xoá studio xoá sạch album, ảnh, lượt chọn, góp ý của khách và của staff', async () => {
    const { studio, photo, chooser } = await makeFixture();
    const user = await prisma.user.create({
      data: { studioId: studio.id, email: `${randomUUID()}@x.vn`, passwordHash: 'h' },
    });
    await prisma.pick.create({ data: { chooserId: chooser.id, photoId: photo.id } });
    await prisma.comment.create({ data: { photoId: photo.id, chooserId: chooser.id, body: 'a' } });
    await prisma.comment.create({ data: { photoId: photo.id, userId: user.id, body: 'b' } });
    await prisma.tagPreset.create({ data: { studioId: studio.id, label: 'Chỉnh sáng' } });

    await prisma.studio.delete({ where: { id: studio.id } });

    const counts = await Promise.all([
      prisma.album.count(),
      prisma.folder.count(),
      prisma.photo.count(),
      prisma.chooser.count(),
      prisma.pick.count(),
      prisma.comment.count(),
      prisma.user.count(),
      prisma.tagPreset.count(),
    ]);
    expect(counts).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('xoá studio A không đụng dữ liệu studio B', async () => {
    const a = await makeFixture();
    const b = await makeFixture();
    await prisma.studio.delete({ where: { id: a.studio.id } });
    expect(await prisma.photo.count({ where: { albumId: b.album.id } })).toBe(1);
  });
});

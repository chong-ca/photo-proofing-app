import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { AlbumShareService } from '../../src/public/album-share.service.js';
import { thumbKey } from '../../src/storage/storage-keys.js';
import { createSentAlbum, createTestApp, plainPng, registerStudio, type SentAlbum, type TestApp } from '../app.js';

let t: TestApp;
let cookie: string;
let studioId: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  ({ cookie, studioId } = await registerStudio(t, { studioName: 'ABC Studio' }));
});

const preview = (token: string) => t.app.get(AlbumShareService).preview(token, new Date());
const image = (token: string) => request(t.http()).get(`/api/public/a/${token}/share.jpg`);

async function setLogo(bytes: Buffer): Promise<void> {
  const key = `studios/${studioId}/logo/logo-1.png`;
  await t.storage.put(key, bytes, 'image/png');
  await t.prisma.studio.update({ where: { id: studioId }, data: { logoKey: key } });
}

async function shareJpeg(token: string): Promise<Buffer> {
  return (await image(token).expect(200).expect('Content-Type', 'image/jpeg')).body as Buffer;
}

async function pixel(jpeg: Buffer, left: number, top: number): Promise<number[]> {
  return [...await sharp(jpeg).extract({ left, top, width: 1, height: 1 }).raw().toBuffer()];
}

/** Chọn ảnh cuối làm bìa và thay file bằng ảnh dọc có màu dễ nhận. */
async function setCover(a: SentAlbum, y: number, look: 'red' | 'split'): Promise<void> {
  const photoId = a.photoIds.at(-1) ?? '';
  const bottom = await sharp({ create: { width: 800, height: 600, channels: 3, background: look === 'red' ? '#ff0000' : '#00aa00' } }).png().toBuffer();
  const webp = await sharp({ create: { width: 800, height: 1200, channels: 3, background: '#ff0000' } })
    .composite([{ input: bottom, left: 0, top: 600 }]).webp().toBuffer();
  await t.storage.put(thumbKey(a.id, photoId, 1600), webp, 'image/webp');
  await t.prisma.album.update({ where: { id: a.id }, data: { coverPhotoId: photoId, coverPositionX: 50, coverPositionY: y } });
}

describe('xem trước link album khi chia sẻ', () => {
  it('có tên album, tên studio; link chọn ảnh và link chỉ xem đều dùng được', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: { title: 'Cưới Minh & Lan', code: 'NOI-BO' } });
    const { viewOnlyToken } = await t.prisma.album.findUniqueOrThrow({ where: { id: a.id } });
    expect(await preview(a.publicToken)).toEqual({
      title: 'Cưới Minh & Lan – ABC Studio',
      description: 'ABC Studio gửi bạn album ảnh. Mở link để xem và chọn ảnh.',
      imagePath: `/api/public/a/${a.publicToken}/share.jpg?v=${a.photoIds[0]}-50-50`,
    });
    expect(await preview(viewOnlyToken)).toMatchObject({
      title: 'Cưới Minh & Lan – ABC Studio',
      description: 'ABC Studio chia sẻ album ảnh. Mở link để xem.',
    });
  });

  it('album có PIN chỉ hiện tên studio, không lộ tên cặp đôi', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: { title: 'Cưới Minh & Lan', pin: '2468' } });
    const result = await preview(a.publicToken);
    expect(result?.title).toBe('ABC Studio');
    expect(JSON.stringify(result)).not.toContain('Minh');
  });

  it('album nháp, hết hạn hoặc link sai: không có xem trước và không có ảnh', async () => {
    await setLogo(await plainPng(120, 40));
    const draft = await request(t.http()).post('/api/albums').set('Cookie', cookie).send({ code: 'D', title: 'Nháp' }).expect(201);
    const draftToken = (draft.body as { publicToken: string }).publicToken;
    const expired = await createSentAlbum(t, cookie, { photoCount: 1 });
    await t.prisma.album.update({ where: { id: expired.id }, data: { storageExpiresAt: new Date(Date.now() - 1000) } });
    for (const token of [draftToken, expired.publicToken, 'khong-ton-tai']) expect(await preview(token)).toBeNull();
    await image(draftToken).expect(404);
    await image(expired.publicToken).expect(410);
    await image('khong-ton-tai').expect(404);
  });

  it('album có PIN: ảnh là logo studio trên khung 1200x630, dù đã chọn ảnh bìa', async () => {
    await setLogo(await plainPng(120, 40));
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: { pin: '2468' } });
    await setCover(a, 0, 'red');
    expect((await preview(a.publicToken))?.imagePath).toBe(`/api/public/a/${a.publicToken}/share.jpg?v=logo-1.png`);
    const jpeg = await shareJpeg(a.publicToken);
    expect(await sharp(jpeg).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
    expect(await pixel(jpeg, 5, 5)).toEqual([255, 255, 255]);
    const [red = 255, , blue = 0] = await pixel(jpeg, 600, 315);
    expect(red).toBeLessThan(70);
    expect(blue).toBeGreaterThan(180);
  });

  it('album có PIN, studio chưa có logo: không có ảnh, không lộ ảnh khách', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: { pin: '2468' } });
    expect((await preview(a.publicToken))?.imagePath).toBeNull();
    await image(a.publicToken).expect(404);
  });

  it('studio đặt PIN sau khi đã gửi link: địa chỉ ảnh bìa cũ không trả ảnh khách nữa', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1 });
    const oldPath = (await preview(a.publicToken))?.imagePath ?? '';
    await request(t.http()).get(oldPath).expect(200);
    await request(t.http()).patch(`/api/albums/${a.id}`).set('Cookie', cookie).send({ pin: '2468' }).expect(200);
    await request(t.http()).get(oldPath).expect(404);
  });

  it('không PIN: dùng ảnh bìa đã chọn, cắt theo vị trí studio chỉnh', async () => {
    await setLogo(await plainPng(120, 40));
    const a = await createSentAlbum(t, cookie, { photoCount: 2 });
    // Nửa trên đỏ, nửa dưới xanh lá: vị trí dọc 0 chỉ thấy đỏ, 100 chỉ thấy xanh.
    for (const [y, color] of [[0, 'red'], [100, 'green']] as const) {
      await setCover(a, y, 'split');
      expect((await preview(a.publicToken))?.imagePath).toBe(`/api/public/a/${a.publicToken}/share.jpg?v=${a.photoIds[1]}-50-${y}`);
      const jpeg = await shareJpeg(a.publicToken);
      expect(await sharp(jpeg).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
      for (const top of [5, 624]) {
        const [red = 0, green = 0] = await pixel(jpeg, 600, top);
        expect(red > green ? 'red' : 'green').toBe(color);
      }
    }
  });

  it('album chưa có ảnh nào thì dùng logo; không có cả logo thì không có ảnh', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1 });
    await t.prisma.photo.deleteMany({ where: { albumId: a.id } });
    expect((await preview(a.publicToken))?.imagePath).toBeNull();
    await image(a.publicToken).expect(404);
    await setLogo(await plainPng(120, 40));
    expect((await preview(a.publicToken))?.imagePath).toContain('?v=logo-1.png');
    await image(a.publicToken).expect(200);
  });
});

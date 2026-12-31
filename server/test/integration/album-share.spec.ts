import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { AlbumShareService } from '../../src/public/album-share.service.js';
import { createSentAlbum, createTestApp, plainPng, registerStudio, type TestApp } from '../app.js';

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

describe('xem trước link album khi chia sẻ', () => {
  it('có tên album, tên studio; link chọn ảnh và link chỉ xem đều dùng được', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: { title: 'Cưới Minh & Lan', code: 'NOI-BO' } });
    const { viewOnlyToken } = await t.prisma.album.findUniqueOrThrow({ where: { id: a.id } });
    expect(await preview(a.publicToken)).toEqual({
      title: 'Cưới Minh & Lan – ABC Studio',
      description: 'ABC Studio gửi bạn album ảnh. Mở link để xem và chọn ảnh.',
      imagePath: null,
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

  it('ảnh xem trước là logo studio trên khung 1200x630, không cần PIN', async () => {
    await setLogo(await plainPng(120, 40));
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: { pin: '2468' } });
    expect((await preview(a.publicToken))?.imagePath).toBe(`/api/public/a/${a.publicToken}/share.jpg?v=logo-1.png`);
    const res = await image(a.publicToken).expect(200).expect('Content-Type', 'image/jpeg');
    const jpeg = res.body as Buffer;
    expect(await sharp(jpeg).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
    const pixel = async (left: number, top: number) => [...await sharp(jpeg).extract({ left, top, width: 1, height: 1 }).raw().toBuffer()];
    expect(await pixel(5, 5)).toEqual([255, 255, 255]);
    const [red = 255, , blue = 0] = await pixel(600, 315);
    expect(red).toBeLessThan(70);
    expect(blue).toBeGreaterThan(180);
  });

  it('studio chưa có logo thì ảnh trả 404', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1 });
    await image(a.publicToken).expect(404);
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { DEFAULT_TAG_PRESETS } from '@trap-anh/shared';
import type { PublicAlbum } from '@trap-anh/shared';
import { createSentAlbum, createTestApp, guest, registerStudio, type SentAlbum, type TestApp } from '../app.js';

let t: TestApp;
let cookie: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  ({ cookie } = await registerStudio(t, { studioName: 'Thanh Liễu Bridal' }));
});
afterEach(() => {
  vi.useRealTimers();
});

const DAY = 86_400_000;

describe('mở album bằng link', () => {
  it('album đã gửi, không PIN: khách xem được ảnh, tên studio, chưa có người chọn', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 2, body: { title: 'Lễ đính hôn Trang & Tín', quota: 10 } });
    const res = await guest(t, a.publicToken).view().expect(200);
    const view = res.body as PublicAlbum;
    expect(view).toMatchObject({
      title: 'Lễ đính hôn Trang & Tín',
      studio: { name: 'Thanh Liễu Bridal' },
      status: 'SENT',
      quota: 10,
      pickedCount: 0,
      selectionOpen: true,
      closedReason: null,
      me: null,
      choosers: [],
    });
    expect(view.photos).toHaveLength(2);
    expect(view.photos[0]).toMatchObject({ fileName: 'IMG_0001.png', pickedBy: [], commentCount: 0 });
    expect(view.tagPresets).toEqual(DEFAULT_TAG_PRESETS);
  });

  it('không lộ thông tin nội bộ: mã album, PIN hash, token, id studio', async () => {
    const a = await createSentAlbum(t, cookie, { body: { code: 'DH CD TRANG' } });
    const text = JSON.stringify((await guest(t, a.publicToken).view().expect(200)).body);
    expect(text).not.toContain('DH CD TRANG');
    expect(text).not.toMatch(/pinHash|storageKey|publicToken|studioId|sizeBytes/);
  });

  it('album DRAFT (chưa gửi) trả 404 như không tồn tại', async () => {
    const res = await request(t.http()).post('/api/albums').set('Cookie', cookie).send({ code: 'D', title: 'd' }).expect(201);
    await guest(t, (res.body as { publicToken: string }).publicToken).view().expect(404);
  });

  it('token sai trả 404', async () => {
    await guest(t, 'khong-ton-tai').view().expect(404);
  });

  it('hết hạn lưu trữ trả 410; đúng mốc hết hạn cũng là 410', async () => {
    const a = await createSentAlbum(t, cookie);
    const expiry = new Date(Date.now() + 10 * DAY);
    await t.prisma.album.update({ where: { id: a.id }, data: { storageExpiresAt: expiry } });

    vi.useFakeTimers({ toFake: ['Date'], now: expiry.getTime() - 1000 });
    await guest(t, a.publicToken).view().expect(200);
    vi.setSystemTime(expiry);
    const res = await guest(t, a.publicToken).view().expect(410);
    expect((res.body as { message: string }).message).toMatch(/hết hạn lưu trữ/);
  });
});

describe('PIN', () => {
  async function pinAlbum(): Promise<SentAlbum> {
    return createSentAlbum(t, cookie, { body: { pin: '2468' } });
  }

  it('chưa nhập PIN trả 401 kèm pinRequired, không lộ ảnh', async () => {
    const a = await pinAlbum();
    const res = await guest(t, a.publicToken).view().expect(401);
    expect(res.body).toMatchObject({ pinRequired: true });
    expect(JSON.stringify(res.body)).not.toMatch(/IMG_|photos/);
  });

  it('PIN đúng thì set cookie và xem được; thiết bị khác vẫn phải nhập', async () => {
    const a = await pinAlbum();
    const g = guest(t, a.publicToken);
    const res = await g.unlock('2468').expect(204);
    const raw = (res.headers['set-cookie'] as unknown as string[])[0] ?? '';
    expect(raw).toMatch(new RegExp(`^pa_${a.id}=`));
    expect(raw).toMatch(/HttpOnly/i);
    await g.view().expect(200);
    await guest(t, a.publicToken, '203.0.113.99').view().expect(401);
  });

  it('PIN sai trả 401; sai 5 lần thì khoá 15 phút (429), kể cả khi nhập đúng', async () => {
    const a = await pinAlbum();
    const g = guest(t, a.publicToken);
    for (let i = 0; i < 4; i++) await g.unlock('0000').expect(401);
    const locked = await g.unlock('0000').expect(429);
    expect((locked.body as { retryAfterSeconds: number }).retryAfterSeconds).toBe(900);
    await g.unlock('2468').expect(429);
  });

  it('khoá theo IP: IP khác cùng album vẫn mở được', async () => {
    const a = await pinAlbum();
    const attacker = guest(t, a.publicToken, '198.51.100.1');
    for (let i = 0; i < 5; i++) await attacker.unlock('0000');
    await attacker.unlock('2468').expect(429);
    await guest(t, a.publicToken, '198.51.100.2').unlock('2468').expect(204);
  });

  it('hết 15 phút thì được thử lại', async () => {
    const a = await pinAlbum();
    const g = guest(t, a.publicToken);
    for (let i = 0; i < 5; i++) await g.unlock('0000');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 15 * 60_000 + 1000 });
    await g.unlock('2468').expect(204);
  });

  it('4 lần sai rồi nhập đúng thì bộ đếm về 0', async () => {
    const a = await pinAlbum();
    const g = guest(t, a.publicToken);
    for (let i = 0; i < 4; i++) await g.unlock('0000').expect(401);
    await g.unlock('2468').expect(204);
    for (let i = 0; i < 4; i++) await g.unlock('0000').expect(401);
  });

  it('lần sai cũ hơn 15 phút không cộng dồn', async () => {
    const a = await pinAlbum();
    const g = guest(t, a.publicToken);
    for (let i = 0; i < 4; i++) await g.unlock('0000').expect(401);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 16 * 60_000 });
    await g.unlock('0000').expect(401);
  });

  it('studio đổi PIN thì phiên cũ hết hiệu lực', async () => {
    const a = await pinAlbum();
    const g = guest(t, a.publicToken);
    await g.unlock('2468').expect(204);
    await request(t.http()).patch(`/api/albums/${a.id}`).set('Cookie', cookie).send({ pin: '1357' }).expect(200);
    await g.view().expect(401);
  });

  it('studio bỏ PIN thì ai có link cũng xem được', async () => {
    const a = await pinAlbum();
    await request(t.http()).patch(`/api/albums/${a.id}`).set('Cookie', cookie).send({ pin: null }).expect(200);
    await guest(t, a.publicToken).view().expect(200);
  });

  it('PIN sai định dạng trả 400 và không tính vào số lần sai', async () => {
    const a = await pinAlbum();
    const g = guest(t, a.publicToken);
    for (let i = 0; i < 6; i++) await g.unlock('abc').expect(400);
    await g.unlock('2468').expect(204);
  });

  it('album không có PIN: gọi unlock trả 204 và không set cookie', async () => {
    const a = await createSentAlbum(t, cookie);
    const res = await guest(t, a.publicToken).unlock('1234').expect(204);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('cookie truy cập của album A không mở được album B cùng PIN', async () => {
    const a = await pinAlbum();
    const b = await pinAlbum();
    const g = guest(t, a.publicToken);
    const res = await g.unlock('2468').expect(204);
    const accessCookie = ((res.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0] ?? '';
    const forged = accessCookie.replace(`pa_${a.id}`, `pa_${b.id}`);
    await request(t.http()).get(`/api/public/a/${b.publicToken}`).set('Cookie', forged).expect(401);
  });
});

describe('tách biệt token studio và token khách', () => {
  it('token truy cập album không dùng làm phiên studio được', async () => {
    const a = await createSentAlbum(t, cookie, { body: { pin: '2468' } });
    const res = await guest(t, a.publicToken).unlock('2468').expect(204);
    const value = ((res.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0]?.split('=')[1] ?? '';
    await request(t.http()).get('/api/auth/me').set('Cookie', `proofing_session=${value}`).expect(401);
  });

  it('phiên studio không dùng làm token truy cập album được', async () => {
    const a = await createSentAlbum(t, cookie, { body: { pin: '2468' } });
    const studioToken = cookie.split('=')[1] ?? '';
    await request(t.http()).get(`/api/public/a/${a.publicToken}`).set('Cookie', `pa_${a.id}=${studioToken}`).expect(401);
  });

  it('token có đúng aid nhưng thiếu dấu PIN bị từ chối', async () => {
    const a = await createSentAlbum(t, cookie, { body: { pin: '2468' } });
    const forged = await t.app.get(JwtService).signAsync({ typ: 'album', aid: a.id });
    await request(t.http()).get(`/api/public/a/${a.publicToken}`).set('Cookie', `pa_${a.id}=${forged}`).expect(401);
  });
});

describe('link ảnh ổn định giữa các lần tải lại', () => {
  // Web poll 15s/lần: nếu URL ảnh đổi mỗi lần thì trình duyệt tải lại cả lưới ảnh.
  it('hai lần xem trong cùng một giờ trả cùng URL ảnh', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1 });
    const g = guest(t, a.publicToken);
    const hourStart = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    vi.useFakeTimers({ toFake: ['Date'], now: hourStart + 60_000 });
    const first = (await g.view().expect(200)).body as PublicAlbum;
    vi.setSystemTime(hourStart + 59 * 60_000);
    const second = (await g.view().expect(200)).body as PublicAlbum;
    expect(second.photos[0]?.thumbUrl).toBe(first.photos[0]?.thumbUrl);
    expect(second.photos[0]?.previewUrl).toBe(first.photos[0]?.previewUrl);
  });

  it('URL ảnh còn hạn ít nhất 1 giờ kể từ lúc nhận và tải được thật', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1 });
    const view = (await guest(t, a.publicToken).view().expect(200)).body as PublicAlbum;
    const url = new URL(view.photos[0]?.thumbUrl ?? '');
    const signedAt = url.searchParams.get('X-Amz-Date') ?? '';
    const signedMs = Date.parse(signedAt.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z'));
    const expiresMs = signedMs + Number(url.searchParams.get('X-Amz-Expires')) * 1000;
    expect(expiresMs - Date.now()).toBeGreaterThanOrEqual(60 * 60 * 1000 - 5000);
    expect((await fetch(url)).status).toBe(200);
  });
});

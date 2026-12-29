import { randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { ENV, type Env } from '../../src/config/env.js';
import { createTestApp, registerStudio, sessionCookieFrom, type TestApp } from '../app.js';

let t: TestApp;
let env: Env;
let token: string;
const email = 'studio-demo@test.vn';
const HOUR = 3_600_000;

beforeAll(async () => { t = await createTestApp(); env = t.app.get<Env>(ENV); });
beforeEach(async () => {
  await t.reset();
  token = randomBytes(32).toString('base64url');
  env.DEMO_LOGIN_EMAIL = email;
  env.DEMO_LOGIN_TOKEN = token;
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => { await t.close(); });

const open = (value: string) => request(t.http()).post('/api/auth/demo').send({ token: value });
const me = (cookie: string) => request(t.http()).get('/api/auth/me').set('Cookie', cookie);
const openCookie = async () => sessionCookieFrom((await open(token).expect(200)).headers['set-cookie']);

describe('Link xem thử studio demo', () => {
  it('mở được nhiều lần, vào đúng studio demo, cookie 24 giờ', async () => {
    const { userId } = await registerStudio(t, { email });
    await registerStudio(t);
    await open(token).expect(200);
    const res = await open(token).expect(200);
    expect(res.body).toMatchObject({ id: userId, email, demo: true });
    expect((res.headers['set-cookie'] as unknown as string[])[0]).toMatch(/Max-Age=86400;.*HttpOnly/i);
    const current = await me(sessionCookieFrom(res.headers['set-cookie'])).expect(200);
    expect(current.body).toMatchObject({ id: userId, demo: true });
  });

  it('chỉ đọc: xem được album nhưng mọi thao tác ghi trả 403 và không đổi dữ liệu', async () => {
    const owner = await registerStudio(t, { email, studioName: 'Studio gốc' });
    const created = await request(t.http()).post('/api/albums').set('Cookie', owner.cookie)
      .send({ code: 'DEMO-1', title: 'Album demo' }).expect(201);
    const albumId = (created.body as { id: string }).id;
    const cookie = await openCookie();

    const list = await request(t.http()).get('/api/albums').set('Cookie', cookie).expect(200);
    expect(list.body).toHaveLength(1);
    await request(t.http()).post('/api/albums').set('Cookie', cookie).send({ code: 'X', title: 'X' }).expect(403);
    await request(t.http()).patch('/api/studio').set('Cookie', cookie).send({ name: 'Bị đổi' }).expect(403);
    await request(t.http()).put('/api/studio/tag-presets').set('Cookie', cookie).send({ labels: [] }).expect(403);
    await request(t.http()).delete(`/api/albums/${albumId}`).set('Cookie', cookie).expect(403);

    expect(await t.prisma.album.count()).toBe(1);
    expect((await t.prisma.studio.findUniqueOrThrow({ where: { id: owner.studioId } })).name).toBe('Studio gốc');
  });

  it('chủ tài khoản đăng nhập bằng mật khẩu vẫn có toàn quyền', async () => {
    const { cookie } = await registerStudio(t, { email });
    await request(t.http()).patch('/api/studio').set('Cookie', cookie).send({ name: 'Tên mới' }).expect(200);
    expect((await me(cookie).expect(200)).body).not.toHaveProperty('demo');
  });

  it('token sai, sai định dạng, tài khoản không tồn tại hoặc studio bị khoá đều không vào được', async () => {
    await open(token).expect(401);
    const { studioId } = await registerStudio(t, { email });
    const wrong = await open(randomBytes(32).toString('base64url')).expect(401);
    expect(wrong.headers['set-cookie']).toBeUndefined();
    await open('abc').expect(400);
    await t.prisma.studio.update({ where: { id: studioId }, data: { suspendedAt: new Date() } });
    await open(token).expect(401);
  });

  it('chưa cấu hình thì link không hoạt động', async () => {
    await registerStudio(t, { email });
    delete env.DEMO_LOGIN_TOKEN;
    delete env.DEMO_LOGIN_EMAIL;
    await open(token).expect(401);
  });

  it('đổi hoặc bỏ token thì link cũ và phiên xem thử đang mở đều mất hiệu lực', async () => {
    await registerStudio(t, { email });
    const cookie = await openCookie();
    env.DEMO_LOGIN_TOKEN = randomBytes(32).toString('base64url');
    await open(token).expect(401);
    await me(cookie).expect(401);
    delete env.DEMO_LOGIN_TOKEN;
    await me(cookie).expect(401);
  });

  it('phiên còn dùng được ngay trước 24 giờ và hết hạn ngay sau đó', async () => {
    await registerStudio(t, { email });
    const cookie = await openCookie();
    const start = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: start + 24 * HOUR - 60_000 });
    await me(cookie).expect(200);
    vi.setSystemTime(start + 24 * HOUR + 60_000);
    await me(cookie).expect(401);
  });
});

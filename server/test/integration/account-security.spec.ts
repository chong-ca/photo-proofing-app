import { createHash, randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { ENV, type Env } from '../../src/config/env.js';
import { MINUTE, RateLimiter } from '../../src/common/rate-limit.js';
import { createTestApp, registerStudio, type TestApp } from '../app.js';

let t: TestApp;
let env: Env;
const email = 'recovery@test.vn';
const original = 'mat-khau-test-123';
const replacement = 'mat-khau-moi-456';
const newToken = () => randomBytes(32).toString('base64url');
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

beforeAll(async () => { t = await createTestApp(); env = t.app.get<Env>(ENV); });
beforeEach(async () => {
  await t.reset();
  env.RESEND_API_KEY = 'test-key';
  env.AUTH_EMAIL_FROM = 'Tráp Ảnh <test@example.test>';
  env.AUTH_EMAIL_ORIGIN = 'https://app.example.test';
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => { await t.close(); });

const forgot = (address: string) => request(t.http()).post('/api/auth/forgot-password').send({ email: address });
const reset = (token: string, password = replacement) => request(t.http()).post('/api/auth/reset-password').send({ token, password });
const login = (password: string) => request(t.http()).post('/api/auth/login').send({ email, password });

async function issueToken(userId: string, expiresAt = new Date(Date.now() + MINUTE)) {
  const token = newToken();
  await t.prisma.user.update({ where: { id: userId }, data: { passwordResetHash: hash(token), passwordResetExpiresAt: expiresAt } });
  return token;
}

describe('Khôi phục mật khẩu Studio', () => {
  it('gửi link qua email đăng nhập, chỉ lưu hash, trả cùng 202 cho email không tồn tại và giới hạn gửi', async () => {
    const { userId } = await registerStudio(t, { email });
    const mail = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));
    const unknown = await forgot('unknown@test.vn').expect(202);
    expect(mail).not.toHaveBeenCalled();
    const known = await forgot(' RECOVERY@test.vn ').expect(202);
    expect(known.text).toBe(unknown.text);
    await vi.waitFor(() => expect(mail).toHaveBeenCalledTimes(1));
    const payload = mail.mock.calls[0]?.[1]?.body;
    if (typeof payload !== 'string') throw new Error('Email payload phải là JSON');
    const body = JSON.parse(payload) as { to: string[]; text: string };
    expect(body.to).toEqual([email]);
    const token = /https:\/\/app\.example\.test\/studio\/reset-password#token=([A-Za-z0-9_-]{43})/.exec(body.text)?.[1];
    expect(token).toBeDefined();
    const user = await t.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.passwordResetHash).toBe(hash(token!));
    expect(user.passwordResetHash).not.toBe(token);
    expect(user.passwordResetExpiresAt?.getTime()).toBeGreaterThan(Date.now());
    await forgot(email).expect(202);
    await forgot(email).expect(202);
    await forgot(email).expect(202);
    expect(mail).toHaveBeenCalledTimes(3);
    await reset(token!).expect(400); // Link cũ bị thay thế.
  });

  it('đặt lại dùng một lần, thu hồi cookie cũ, cho đăng nhập bằng mật khẩu mới', async () => {
    const { cookie, userId } = await registerStudio(t, { email, password: original });
    const token = await issueToken(userId);
    await reset(token).expect(204);
    await reset(token).expect(400);
    await request(t.http()).get('/api/auth/me').set('Cookie', cookie).expect(401);
    await login(original).expect(401);
    await login(replacement).expect(200);
    const user = await t.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.passwordResetHash).toBeNull();
    expect(user.sessionVersion).toBe(1);
  });

  it('request reset song song chỉ một lần thành công', async () => {
    const { userId } = await registerStudio(t, { email });
    const token = await issueToken(userId);
    const results = await Promise.all([reset(token), reset(token, 'mat-khau-song-song')]);
    expect(results.map((result) => result.status).sort()).toEqual([204, 400]);
  });

  it('token sai/hết hạn, mật khẩu yếu, studio khoá đều không đổi được mật khẩu', async () => {
    const { userId, studioId } = await registerStudio(t, { email });
    await reset(newToken()).expect(400);
    await reset(await issueToken(userId, new Date(Date.now() - 1))).expect(400);
    const valid = await issueToken(userId);
    await reset(valid, 'short').expect(400);
    await t.prisma.studio.update({ where: { id: studioId }, data: { suspendedAt: new Date() } });
    await reset(valid).expect(400);
  });

  it('chưa cấu hình email trả 503 cho mọi email, không tự tạo token', async () => {
    const { userId } = await registerStudio(t, { email });
    delete env.AUTH_EMAIL_FROM;
    await forgot(email).expect(503);
    await forgot('unknown@test.vn').expect(503);
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: userId } })).passwordResetHash).toBeNull();
  });
});

describe('Giới hạn request và bảo vệ trình duyệt', () => {
  it('counter atomic, độc lập theo identity, tự mở lại khi hết hạn', async () => {
    const limiter = t.app.get(RateLimiter);
    const policy = { scope: 'race-test', max: 4, windowMs: MINUTE };
    const now = new Date();
    const results = await Promise.all(Array.from({ length: 10 }, () => limiter.consume(policy, 'client-a', now)));
    expect(results.filter((v) => v === 0)).toHaveLength(4);
    expect(results.filter((v) => v === 60)).toHaveLength(6);
    expect(await limiter.consume(policy, 'client-b', now)).toBe(0);
    expect(await limiter.consume(policy, 'client-a', new Date(now.getTime() + MINUTE))).toBe(0);
  });

  it('login bị giới hạn trước khi kiểm mật khẩu, trả Retry-After, IP khác vẫn dùng được', async () => {
    for (let i = 0; i < 30; i++) {
      await request(t.http()).post('/api/auth/login').set('X-Forwarded-For', '203.0.113.1').send({}).expect(400);
    }
    const blocked = await request(t.http()).post('/api/auth/login').set('X-Forwarded-For', '203.0.113.1').send({}).expect(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    await request(t.http()).post('/api/auth/login').set('X-Forwarded-For', '203.0.113.2').send({}).expect(400);
  });

  it('ngăn POST cross-site, không chặn API client cùng origin', async () => {
    await request(t.http()).post('/api/auth/logout').set('Sec-Fetch-Site', 'cross-site').expect(403);
    const response = await request(t.http()).post('/api/auth/logout').set('Sec-Fetch-Site', 'same-origin').expect(204);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
  });
});

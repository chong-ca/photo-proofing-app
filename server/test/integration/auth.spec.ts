import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { createTestApp, registerStudio, sessionCookieFrom, type TestApp } from '../app.js';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});
afterEach(() => {
  vi.useRealTimers();
});

const PASSWORD = 'mat-khau-test-123';

describe('POST /api/auth/register', () => {
  it('tạo studio + OWNER và set cookie phiên httpOnly, SameSite=Lax, 7 ngày', async () => {
    const res = await request(t.http())
      .post('/api/auth/register')
      .send({ studioName: 'Đông Đô Studio', email: 'Owner@DongDo.vn', password: PASSWORD })
      .expect(201);

    expect(res.body).toMatchObject({
      email: 'owner@dongdo.vn',
      role: 'OWNER',
      studio: { name: 'Đông Đô Studio', slug: 'dong-do-studio' },
    });
    const raw = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('proofing_session='));
    expect(raw).toBeDefined();
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Lax/i);
    expect(raw).toMatch(/Max-Age=604800/);
    expect(raw).not.toMatch(/Secure/);

    const user = await t.prisma.user.findUniqueOrThrow({ where: { email: 'owner@dongdo.vn' } });
    expect(user.passwordHash).not.toContain(PASSWORD);
    expect(user.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('email trùng (khác hoa thường) trả 409 và không tạo thêm studio', async () => {
    await registerStudio(t, { email: 'a@test.vn' });
    await request(t.http())
      .post('/api/auth/register')
      .send({ studioName: 'Khác', email: 'A@Test.VN', password: PASSWORD })
      .expect(409);
    expect(await t.prisma.studio.count()).toBe(1);
  });

  it('hai studio cùng tên nhận hai slug khác nhau', async () => {
    await registerStudio(t, { studioName: 'Hoa Studio' });
    await registerStudio(t, { studioName: 'Hoa Studio' });
    const slugs = (await t.prisma.studio.findMany()).map((s) => s.slug);
    expect(new Set(slugs).size).toBe(2);
    expect(slugs).toContain('hoa-studio');
  });

  it.each([
    ['email sai định dạng', { email: 'khong-phai-email' }],
    ['mật khẩu 7 ký tự', { password: '1234567' }],
    ['mật khẩu 129 ký tự', { password: 'a'.repeat(129) }],
    ['tên studio chỉ có khoảng trắng', { studioName: '   ' }],
    ['thiếu tên studio', { studioName: undefined }],
  ])('%s trả 400', async (_, override) => {
    const res = await request(t.http())
      .post('/api/auth/register')
      .send({ studioName: 'S', email: 'x@test.vn', password: PASSWORD, ...override })
      .expect(400);
    expect((res.body as { errors: unknown[] }).errors.length).toBeGreaterThan(0);
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('mật khẩu đúng 8 và đúng 128 ký tự được chấp nhận', async () => {
    await registerStudio(t, { password: '12345678' });
    await registerStudio(t, { password: 'a'.repeat(128) });
  });
});

describe('POST /api/auth/login', () => {
  it('đúng mật khẩu trả 200 và cookie phiên dùng được', async () => {
    await registerStudio(t, { email: 'login@test.vn' });
    const res = await request(t.http())
      .post('/api/auth/login')
      .send({ email: ' LOGIN@test.vn ', password: PASSWORD })
      .expect(200);
    const cookie = sessionCookieFrom(res.headers['set-cookie']);
    await request(t.http()).get('/api/auth/me').set('Cookie', cookie).expect(200);
  });

  it('sai mật khẩu và email không tồn tại trả cùng 401, cùng thông báo', async () => {
    await registerStudio(t, { email: 'login@test.vn' });
    const wrong = await request(t.http())
      .post('/api/auth/login')
      .send({ email: 'login@test.vn', password: 'sai-mat-khau' })
      .expect(401);
    const unknown = await request(t.http())
      .post('/api/auth/login')
      .send({ email: 'nobody@test.vn', password: 'sai-mat-khau' })
      .expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.headers['set-cookie']).toBeUndefined();
  });

  it('body thiếu mật khẩu trả 400', async () => {
    await request(t.http()).post('/api/auth/login').send({ email: 'a@test.vn' }).expect(400);
  });
});

describe('GET /api/auth/me và phiên', () => {
  it('không có cookie trả 401', async () => {
    await request(t.http()).get('/api/auth/me').expect(401);
  });

  it('token bị sửa chữ ký trả 401', async () => {
    const { cookie } = await registerStudio(t);
    const tampered = cookie.slice(0, -2) + (cookie.endsWith('AA') ? 'BB' : 'AA');
    await request(t.http()).get('/api/auth/me').set('Cookie', tampered).expect(401);
  });

  it('token ký bằng secret khác trả 401', async () => {
    const { userId } = await registerStudio(t);
    const forged = await new JwtService({ secret: 'x'.repeat(48) }).signAsync({ sub: userId });
    await request(t.http()).get('/api/auth/me').set('Cookie', `proofing_session=${forged}`).expect(401);
  });

  it('token alg=none trả 401', async () => {
    const { userId } = await registerStudio(t);
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: userId })}.`;
    await request(t.http()).get('/api/auth/me').set('Cookie', `proofing_session=${none}`).expect(401);
  });

  it('quá 7 ngày thì phiên hết hạn', async () => {
    const { cookie } = await registerStudio(t);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 7 * 86_400_000 + 60_000 });
    await request(t.http()).get('/api/auth/me').set('Cookie', cookie).expect(401);
  });

  it('ngay trước mốc 7 ngày vẫn còn phiên', async () => {
    const { cookie } = await registerStudio(t);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 7 * 86_400_000 - 60_000 });
    await request(t.http()).get('/api/auth/me').set('Cookie', cookie).expect(200);
  });

  it('user đã bị xoá thì cookie cũ hết tác dụng', async () => {
    const { cookie, userId } = await registerStudio(t);
    await t.prisma.user.delete({ where: { id: userId } });
    await request(t.http()).get('/api/auth/me').set('Cookie', cookie).expect(401);
  });

  it('logout trả 204 và xoá cookie', async () => {
    const res = await request(t.http()).post('/api/auth/logout').expect(204);
    const raw = (res.headers['set-cookie'] as unknown as string[])[0] ?? '';
    expect(raw).toMatch(/^proofing_session=;/);
    expect(raw).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

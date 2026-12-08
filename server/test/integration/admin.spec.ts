import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createSentAlbum, createTestApp, guest, registerStudio, type TestApp } from '../app.js';
import { hashSecret } from '../../src/auth/password.js';
import { SEED_ADMIN_EMAIL, seedPlatform } from '../../prisma/seed.js';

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

const ADMIN_EMAIL = 'admin@test.vn';
const ADMIN_PASSWORD = 'mat-khau-admin-123';
const MISSING_ID = '00000000-0000-7000-8000-000000000000';

function cookieFrom(header: unknown, name: string): string | undefined {
  const list = Array.isArray(header) ? (header as string[]) : typeof header === 'string' ? [header] : [];
  return list.find((c) => c.startsWith(`${name}=`));
}

/** Tạo tài khoản admin rồi đăng nhập qua API, trả cookie phiên admin. */
async function loginAdmin(): Promise<string> {
  await t.prisma.platformAdmin.create({ data: { email: ADMIN_EMAIL, passwordHash: await hashSecret(ADMIN_PASSWORD) } });
  const res = await request(t.http())
    .post('/api/admin/auth/login')
    .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
    .expect(200);
  const raw = cookieFrom(res.headers['set-cookie'], 'proofing_admin');
  if (!raw) throw new Error('Response không set cookie admin');
  return raw.split(';')[0] ?? '';
}

interface PlanBody {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  studioCount: number;
}

async function createPlan(admin: string, body: Record<string, unknown>): Promise<PlanBody> {
  const res = await request(t.http())
    .post('/api/admin/plans')
    .set('Cookie', admin)
    .send({ code: 'free', name: 'Miễn phí', priceVnd: 0, albumsPerMonth: 5, ...body })
    .expect(201);
  return res.body as PlanBody;
}

let albumSeq = 0;
function createAlbum(cookie: string) {
  albumSeq += 1;
  return request(t.http()).post('/api/albums').set('Cookie', cookie).send({ code: `Q-${albumSeq}`, title: 'Album' });
}

describe('đăng nhập super admin', () => {
  it('đăng nhập đúng: cookie riêng httpOnly, SameSite=Lax, 12 giờ; /me trả tài khoản', async () => {
    await t.prisma.platformAdmin.create({ data: { email: ADMIN_EMAIL, passwordHash: await hashSecret(ADMIN_PASSWORD) } });
    const res = await request(t.http())
      .post('/api/admin/auth/login')
      .send({ email: 'Admin@Test.VN', password: ADMIN_PASSWORD })
      .expect(200);

    expect(res.body).toMatchObject({ email: ADMIN_EMAIL });
    expect(JSON.stringify(res.body)).not.toContain('argon2');
    const raw = cookieFrom(res.headers['set-cookie'], 'proofing_admin');
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Lax/i);
    expect(raw).toMatch(/Max-Age=43200/);
    expect(cookieFrom(res.headers['set-cookie'], 'proofing_session')).toBeUndefined();

    const me = await request(t.http())
      .get('/api/admin/auth/me')
      .set('Cookie', raw?.split(';')[0] ?? '')
      .expect(200);
    expect(me.body).toMatchObject({ email: ADMIN_EMAIL });
  });

  it.each([
    ['sai mật khẩu', { email: ADMIN_EMAIL, password: 'sai-mat-khau-123' }],
    ['email không tồn tại', { email: 'khac@test.vn', password: ADMIN_PASSWORD }],
  ])('%s trả 401 cùng một thông báo', async (_, body) => {
    await t.prisma.platformAdmin.create({ data: { email: ADMIN_EMAIL, passwordHash: await hashSecret(ADMIN_PASSWORD) } });
    const res = await request(t.http()).post('/api/admin/auth/login').send(body).expect(401);
    expect((res.body as { message: string }).message).toBe('Email hoặc mật khẩu không đúng');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('body thiếu mật khẩu trả 400', async () => {
    await request(t.http()).post('/api/admin/auth/login').send({ email: ADMIN_EMAIL }).expect(400);
  });

  it('tài khoản studio không đăng nhập được vào admin', async () => {
    await registerStudio(t, { email: 'owner@test.vn', password: ADMIN_PASSWORD });
    await request(t.http()).post('/api/admin/auth/login').send({ email: 'owner@test.vn', password: ADMIN_PASSWORD }).expect(401);
  });

  it('không có cookie, hoặc chỉ có phiên studio: API admin trả 401', async () => {
    const studio = await registerStudio(t);
    await request(t.http()).get('/api/admin/plans').expect(401);
    await request(t.http()).get('/api/admin/plans').set('Cookie', studio.cookie).expect(401);
    await request(t.http()).get('/api/admin/auth/me').set('Cookie', studio.cookie).expect(401);
  });

  it('token của loại phiên này đặt vào cookie của loại kia đều bị từ chối', async () => {
    const admin = await loginAdmin();
    const studio = await registerStudio(t);
    const adminToken = admin.split('=')[1] ?? '';
    const studioToken = studio.cookie.split('=')[1] ?? '';

    await request(t.http()).get('/api/auth/me').set('Cookie', `proofing_session=${adminToken}`).expect(401);
    await request(t.http()).get('/api/admin/auth/me').set('Cookie', `proofing_admin=${studioToken}`).expect(401);
  });

  it('đăng xuất xoá cookie; tài khoản bị xoá thì phiên cũ hết hiệu lực', async () => {
    const admin = await loginAdmin();
    const out = await request(t.http()).post('/api/admin/auth/logout').set('Cookie', admin).expect(204);
    expect(cookieFrom(out.headers['set-cookie'], 'proofing_admin')).toMatch(/^proofing_admin=;/);

    await t.prisma.platformAdmin.deleteMany();
    await request(t.http()).get('/api/admin/auth/me').set('Cookie', admin).expect(401);
  });
});

describe('quản lý gói', () => {
  it('tạo gói, liệt kê theo thứ tự sắp xếp kèm số studio đang dùng', async () => {
    const admin = await loginAdmin();
    await createPlan(admin, { code: 'pro', name: 'Pro', priceVnd: 799_000, albumsPerMonth: null, sortOrder: 2 });
    const free = await createPlan(admin, { isDefault: true, sortOrder: 0 });
    await registerStudio(t);

    const res = await request(t.http()).get('/api/admin/plans').set('Cookie', admin).expect(200);
    expect(res.body).toMatchObject([
      { id: free.id, code: 'free', priceVnd: 0, albumsPerMonth: 5, isDefault: true, isActive: true, studioCount: 1 },
      { code: 'pro', priceVnd: 799_000, albumsPerMonth: null, isDefault: false, studioCount: 0 },
    ]);
  });

  it('trùng mã trả 409', async () => {
    const admin = await loginAdmin();
    await createPlan(admin, {});
    await request(t.http())
      .post('/api/admin/plans')
      .set('Cookie', admin)
      .send({ code: 'FREE', name: 'Khác', priceVnd: 0, albumsPerMonth: null })
      .expect(409);
    expect(await t.prisma.plan.count()).toBe(1);
  });

  it.each([
    ['giá âm', { priceVnd: -1 }],
    ['giá lẻ', { priceVnd: 99.5 }],
    ['0 album mỗi tháng', { albumsPerMonth: 0 }],
    ['thiếu tên', { name: '' }],
  ])('%s trả 400 và không tạo gói', async (_, override) => {
    const admin = await loginAdmin();
    await request(t.http())
      .post('/api/admin/plans')
      .set('Cookie', admin)
      .send({ code: 'x', name: 'X', priceVnd: 1000, albumsPerMonth: 1, ...override })
      .expect(400);
    expect(await t.prisma.plan.count()).toBe(0);
  });

  it('đặt gói khác làm mặc định thì gói mặc định cũ được bỏ đánh dấu', async () => {
    const admin = await loginAdmin();
    const free = await createPlan(admin, { isDefault: true });
    const pro = await createPlan(admin, { code: 'pro', name: 'Pro' });

    await request(t.http()).patch(`/api/admin/plans/${pro.id}`).set('Cookie', admin).send({ isDefault: true }).expect(200);

    const rows = await t.prisma.plan.findMany({ where: { isDefault: true } });
    expect(rows.map((r) => r.id)).toEqual([pro.id]);
    expect((await t.prisma.plan.findUniqueOrThrow({ where: { id: free.id } })).isDefault).toBe(false);
  });

  it('tạo gói mới làm mặc định cũng bỏ đánh dấu gói cũ', async () => {
    const admin = await loginAdmin();
    await createPlan(admin, { isDefault: true });
    const pro = await createPlan(admin, { code: 'pro', name: 'Pro', isDefault: true });
    const rows = await t.prisma.plan.findMany({ where: { isDefault: true } });
    expect(rows.map((r) => r.id)).toEqual([pro.id]);
  });

  it('tắt gói đang là mặc định trả 422, gói giữ nguyên', async () => {
    const admin = await loginAdmin();
    const free = await createPlan(admin, { isDefault: true });
    await request(t.http()).patch(`/api/admin/plans/${free.id}`).set('Cookie', admin).send({ isActive: false }).expect(422);
    expect((await t.prisma.plan.findUniqueOrThrow({ where: { id: free.id } })).isActive).toBe(true);
  });

  it('sửa giá và giới hạn; gỡ giới hạn bằng null', async () => {
    const admin = await loginAdmin();
    const plan = await createPlan(admin, {});
    const res = await request(t.http())
      .patch(`/api/admin/plans/${plan.id}`)
      .set('Cookie', admin)
      .send({ priceVnd: 199_000, albumsPerMonth: null })
      .expect(200);
    expect(res.body).toMatchObject({ priceVnd: 199_000, albumsPerMonth: null, code: 'free' });
  });

  it('gói không tồn tại trả 404; id sai dạng hoặc body rỗng trả 400', async () => {
    const admin = await loginAdmin();
    const plan = await createPlan(admin, {});
    await request(t.http()).patch(`/api/admin/plans/${MISSING_ID}`).set('Cookie', admin).send({ name: 'A' }).expect(404);
    await request(t.http()).patch('/api/admin/plans/abc').set('Cookie', admin).send({ name: 'A' }).expect(400);
    await request(t.http()).patch(`/api/admin/plans/${plan.id}`).set('Cookie', admin).send({}).expect(400);
    await request(t.http()).delete(`/api/admin/plans/${MISSING_ID}`).set('Cookie', admin).expect(404);
  });

  it('không xoá được gói mặc định hoặc gói còn studio dùng; gói trống thì xoá được', async () => {
    const admin = await loginAdmin();
    const free = await createPlan(admin, { isDefault: true });
    const pro = await createPlan(admin, { code: 'pro', name: 'Pro' });
    const empty = await createPlan(admin, { code: 'trong', name: 'Trống' });
    const studio = await registerStudio(t);
    await t.prisma.studio.update({ where: { id: studio.studioId }, data: { planId: pro.id } });

    await request(t.http()).delete(`/api/admin/plans/${free.id}`).set('Cookie', admin).expect(409);
    await request(t.http()).delete(`/api/admin/plans/${pro.id}`).set('Cookie', admin).expect(409);
    await request(t.http()).delete(`/api/admin/plans/${empty.id}`).set('Cookie', admin).expect(204);

    expect((await t.prisma.plan.findMany()).map((p) => p.code).sort()).toEqual(['free', 'pro']);
  });
});

describe('GET /api/public/plans', () => {
  it('không cần đăng nhập, chỉ trả gói đang bật và không lộ id hay cờ nội bộ', async () => {
    const admin = await loginAdmin();
    await createPlan(admin, { isDefault: true });
    await createPlan(admin, { code: 'an', name: 'Ẩn', isActive: false, sortOrder: 1 });

    const res = await request(t.http()).get('/api/public/plans').expect(200);
    expect(res.body).toEqual([{ code: 'free', name: 'Miễn phí', priceVnd: 0, albumsPerMonth: 5 }]);
  });

  it('chưa có gói nào trả mảng rỗng', async () => {
    const res = await request(t.http()).get('/api/public/plans').expect(200);
    expect(res.body).toEqual([]);
  });
});

describe('quản lý studio', () => {
  it('liệt kê studio kèm email chủ, gói, số album, số ảnh và dung lượng', async () => {
    const admin = await loginAdmin();
    const a = await registerStudio(t, { studioName: 'Studio A', email: 'a@test.vn' });
    await registerStudio(t, { studioName: 'Studio B', email: 'b@test.vn' });
    const sent = await createSentAlbum(t, a.cookie, { photoCount: 2 });
    const old = await createAlbum(a.cookie).expect(201);
    await t.prisma.album.update({
      where: { id: (old.body as { id: string }).id },
      data: { createdAt: new Date('2020-01-15T00:00:00.000Z') },
    });
    const bytes = await t.prisma.photo.aggregate({ where: { albumId: sent.id }, _sum: { sizeBytes: true } });

    const res = await request(t.http()).get('/api/admin/studios').set('Cookie', admin).expect(200);
    const list = res.body as { name: string }[];
    expect(list.map((s) => s.name)).toEqual(['Studio B', 'Studio A']);
    expect(list[1]).toMatchObject({
      id: a.studioId,
      ownerEmail: 'a@test.vn',
      plan: null,
      planExpiresAt: null,
      suspendedAt: null,
      albumCount: 2,
      albumsThisMonth: 1,
      photoCount: 2,
      storageBytes: Number(bytes._sum.sizeBytes),
    });
    expect(list[0]).toMatchObject({ ownerEmail: 'b@test.vn', albumCount: 0, albumsThisMonth: 0, photoCount: 0, storageBytes: 0 });
  });

  it('gán gói kèm hạn; gỡ gói thì hạn cũng được gỡ', async () => {
    const admin = await loginAdmin();
    const pro = await createPlan(admin, { code: 'pro', name: 'Pro' });
    const studio = await registerStudio(t);

    const assigned = await request(t.http())
      .patch(`/api/admin/studios/${studio.studioId}`)
      .set('Cookie', admin)
      .send({ planId: pro.id, planExpiresAt: '2030-01-01T00:00:00+07:00' })
      .expect(200);
    expect(assigned.body).toMatchObject({ plan: { id: pro.id, name: 'Pro' }, planExpiresAt: '2029-12-31T17:00:00.000Z' });

    const cleared = await request(t.http())
      .patch(`/api/admin/studios/${studio.studioId}`)
      .set('Cookie', admin)
      .send({ planId: null })
      .expect(200);
    expect(cleared.body).toMatchObject({ plan: null, planExpiresAt: null });
  });

  it('gói không tồn tại trả 422, studio không tồn tại trả 404, body sai trả 400', async () => {
    const admin = await loginAdmin();
    const studio = await registerStudio(t);
    const url = `/api/admin/studios/${studio.studioId}`;
    await request(t.http()).patch(url).set('Cookie', admin).send({ planId: MISSING_ID }).expect(422);
    await request(t.http()).patch(`/api/admin/studios/${MISSING_ID}`).set('Cookie', admin).send({ suspended: true }).expect(404);
    await request(t.http()).patch(url).set('Cookie', admin).send({}).expect(400);
    await request(t.http()).patch(url).set('Cookie', admin).send({ planExpiresAt: 'mai' }).expect(400);
    await request(t.http()).patch(url).set('Cookie', studio.cookie).send({ suspended: true }).expect(401);
  });

  it('tạm khoá: phiên cũ mất hiệu lực, đăng nhập bị 403, link khách vẫn mở; mở khoá thì dùng lại được', async () => {
    const admin = await loginAdmin();
    const studio = await registerStudio(t, { email: 'khoa@test.vn', password: ADMIN_PASSWORD });
    const album = await createSentAlbum(t, studio.cookie, { photoCount: 1 });
    const url = `/api/admin/studios/${studio.studioId}`;

    const first = await request(t.http()).patch(url).set('Cookie', admin).send({ suspended: true }).expect(200);
    const suspendedAt = (first.body as { suspendedAt: string }).suspendedAt;
    expect(suspendedAt).not.toBeNull();

    await request(t.http()).get('/api/auth/me').set('Cookie', studio.cookie).expect(401);
    await request(t.http()).get('/api/albums').set('Cookie', studio.cookie).expect(401);
    const login = await request(t.http())
      .post('/api/auth/login')
      .send({ email: 'khoa@test.vn', password: ADMIN_PASSWORD })
      .expect(403);
    expect(login.headers['set-cookie']).toBeUndefined();
    // Sai mật khẩu vẫn là 401: không lộ trạng thái khoá cho người không biết mật khẩu.
    await request(t.http()).post('/api/auth/login').send({ email: 'khoa@test.vn', password: 'sai-mat-khau-123' }).expect(401);
    await guest(t, album.publicToken).view().expect(200);

    const again = await request(t.http()).patch(url).set('Cookie', admin).send({ suspended: true }).expect(200);
    expect((again.body as { suspendedAt: string }).suspendedAt).toBe(suspendedAt);

    const opened = await request(t.http()).patch(url).set('Cookie', admin).send({ suspended: false }).expect(200);
    expect((opened.body as { suspendedAt: string | null }).suspendedAt).toBeNull();
    await request(t.http()).get('/api/auth/me').set('Cookie', studio.cookie).expect(200);
  });

  it('tổng quan đếm studio, studio bị khoá, album, ảnh và dung lượng', async () => {
    const admin = await loginAdmin();
    const a = await registerStudio(t);
    const b = await registerStudio(t);
    await createSentAlbum(t, a.cookie, { photoCount: 3 });
    await t.prisma.studio.update({
      where: { id: b.studioId },
      data: { suspendedAt: new Date(), createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) },
    });
    const bytes = await t.prisma.photo.aggregate({ _sum: { sizeBytes: true } });

    const res = await request(t.http()).get('/api/admin/overview').set('Cookie', admin).expect(200);
    expect(res.body).toEqual({
      studioCount: 2,
      suspendedStudioCount: 1,
      newStudioCount: 1,
      albumCount: 1,
      photoCount: 3,
      storageBytes: Number(bytes._sum.sizeBytes),
    });
  });

  it('chưa có dữ liệu: tổng quan toàn số 0', async () => {
    const admin = await loginAdmin();
    const res = await request(t.http()).get('/api/admin/overview').set('Cookie', admin).expect(200);
    expect(res.body).toEqual({
      studioCount: 0,
      suspendedStudioCount: 0,
      newStudioCount: 0,
      albumCount: 0,
      photoCount: 0,
      storageBytes: 0,
    });
  });
});

describe('gói của studio', () => {
  it('studio đăng ký mới nhận gói mặc định; chưa có gói mặc định thì để trống', async () => {
    const before = await registerStudio(t);
    const admin = await loginAdmin();
    const free = await createPlan(admin, { isDefault: true });
    const after = await registerStudio(t);

    expect((await t.prisma.studio.findUniqueOrThrow({ where: { id: before.studioId } })).planId).toBeNull();
    expect((await t.prisma.studio.findUniqueOrThrow({ where: { id: after.studioId } })).planId).toBe(free.id);
  });

  it('chặn tạo album khi đủ số album trong tháng; album tháng trước không tính', async () => {
    const admin = await loginAdmin();
    await createPlan(admin, { isDefault: true, albumsPerMonth: 2 });
    const studio = await registerStudio(t);

    const first = await createAlbum(studio.cookie).expect(201);
    await createAlbum(studio.cookie).expect(201);
    const blocked = await createAlbum(studio.cookie).expect(403);
    expect((blocked.body as { message: string }).message).toContain('tối đa 2 album mỗi tháng');
    expect(await t.prisma.album.count()).toBe(2);
    expect(await t.prisma.folder.count()).toBe(2);

    await t.prisma.album.update({
      where: { id: (first.body as { id: string }).id },
      data: { createdAt: new Date('2020-01-15T00:00:00.000Z') },
    });
    await createAlbum(studio.cookie).expect(201);
  });

  it('giới hạn tính riêng từng studio', async () => {
    const admin = await loginAdmin();
    await createPlan(admin, { isDefault: true, albumsPerMonth: 1 });
    const a = await registerStudio(t);
    const b = await registerStudio(t);
    await createAlbum(a.cookie).expect(201);
    await createAlbum(a.cookie).expect(403);
    await createAlbum(b.cookie).expect(201);
  });

  it('gói không giới hạn và studio chưa gán gói đều tạo được vượt mức gói mặc định', async () => {
    const noPlan = await registerStudio(t);
    const admin = await loginAdmin();
    await createPlan(admin, { isDefault: true, albumsPerMonth: 1 });
    const pro = await createPlan(admin, { code: 'pro', name: 'Pro', albumsPerMonth: null });
    const paid = await registerStudio(t);
    await t.prisma.studio.update({ where: { id: paid.studioId }, data: { planId: pro.id } });

    for (const cookie of [noPlan.cookie, paid.cookie]) {
      await createAlbum(cookie).expect(201);
      await createAlbum(cookie).expect(201);
    }
  });

  it('gói trả phí hết hạn thì áp giới hạn của gói mặc định; còn hạn thì theo gói', async () => {
    const admin = await loginAdmin();
    await createPlan(admin, { isDefault: true, albumsPerMonth: 1 });
    const pro = await createPlan(admin, { code: 'pro', name: 'Pro', albumsPerMonth: null });
    const studio = await registerStudio(t);
    const setExpiry = (planExpiresAt: Date) =>
      t.prisma.studio.update({ where: { id: studio.studioId }, data: { planId: pro.id, planExpiresAt } });

    await setExpiry(new Date(Date.now() + 60_000));
    await createAlbum(studio.cookie).expect(201);
    await createAlbum(studio.cookie).expect(201);

    await setExpiry(new Date(Date.now() - 1000));
    await createAlbum(studio.cookie).expect(403);
  });

  it('hai request tạo album cùng lúc không cùng lọt qua giới hạn 1 album', async () => {
    const admin = await loginAdmin();
    await createPlan(admin, { isDefault: true, albumsPerMonth: 1 });
    const studio = await registerStudio(t);

    const results = await Promise.all([createAlbum(studio.cookie), createAlbum(studio.cookie), createAlbum(studio.cookie)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 403, 403]);
    expect(await t.prisma.album.count()).toBe(1);
  });
});

describe('seedPlatform', () => {
  it('tạo 3 gói mẫu với đúng một gói mặc định và tài khoản admin; chạy lại không đổi gì', async () => {
    await seedPlatform(t.prisma, ADMIN_PASSWORD);
    await t.prisma.plan.update({ where: { code: 'studio' }, data: { priceVnd: 450_000 } });
    await seedPlatform(t.prisma, 'mat-khau-khac-456');

    const plans = await t.prisma.plan.findMany({ orderBy: { sortOrder: 'asc' } });
    expect(plans.map((p) => [p.code, p.priceVnd, p.albumsPerMonth, p.isDefault])).toEqual([
      ['free', 0, 5, true],
      ['studio', 450_000, 30, false],
      ['pro', 799_000, null, false],
    ]);
    expect(await t.prisma.platformAdmin.count()).toBe(1);
    await request(t.http()).post('/api/admin/auth/login').send({ email: SEED_ADMIN_EMAIL, password: ADMIN_PASSWORD }).expect(200);
  });

  it('không có mật khẩu thì không tạo tài khoản admin', async () => {
    await seedPlatform(t.prisma);
    expect(await t.prisma.platformAdmin.count()).toBe(0);
    expect(await t.prisma.plan.count()).toBe(3);
  });
});

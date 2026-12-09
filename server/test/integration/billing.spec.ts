import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { adminTransferOrderSchema, studioBillingSchema, transferOrderSchema, type CreateTransferRequest } from '@trap-anh/shared';
import { hashSecret } from '../../src/auth/password.js';
import { createTestApp, registerStudio, type TestApp } from '../app.js';

const studioPath = '/api/studio/billing';
const paymentsPath = '/api/admin/payments';
const priceVnd = 399_000;
const bank = { bankName: 'Ngân hàng test', accountNumber: '00123456789', accountHolder: 'CHU TAI KHOAN TEST' };
const plan = { code: 'studio', name: 'Studio', priceVnd, albumsPerMonth: 30 };

let t: TestApp;
let adminCookie: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  const email = 'billing-admin@test.vn';
  const password = 'billing-test-password';
  await t.prisma.platformAdmin.create({ data: { email, passwordHash: await hashSecret(password) } });
  const login = await request(t.http()).post('/api/admin/auth/login').send({ email, password }).expect(200);
  const cookies = login.headers['set-cookie'] as unknown as string[];
  adminCookie = cookies[0]?.split(';')[0] ?? '';
});

function create(cookie: string, body: CreateTransferRequest = { requestId: randomUUID(), planCode: plan.code, priceVnd }) {
  return request(t.http()).post(`${studioPath}/orders`).set('Cookie', cookie).send(body);
}

function summary(cookie: string) {
  return request(t.http()).get(studioPath).set('Cookie', cookie);
}

function saveBank(account = bank) {
  return request(t.http()).put(`${paymentsPath}/settings`).set('Cookie', adminCookie).send(account);
}

function review(id: string, body: { status: 'APPROVED' } | { status: 'REJECTED'; reason: string }) {
  return request(t.http()).put(`${paymentsPath}/${id}/review`).set('Cookie', adminCookie).send(body);
}

describe('thanh toán chuyển khoản', () => {
  it('giữ nguyên chi tiết lúc đặt, chờ admin xác nhận và chỉ kích hoạt một lần khi xử lý đồng thời', async () => {
    await t.prisma.plan.create({ data: plan });
    await saveBank().expect(200, bank);
    const studio = await registerStudio(t);
    const other = await registerStudio(t);
    const body = { requestId: randomUUID(), planCode: plan.code, priceVnd };
    const [first, second] = await Promise.all([
      create(studio.cookie, body).expect(201),
      create(studio.cookie).expect(201),
    ]);
    const order = transferOrderSchema.parse(first.body);
    expect(transferOrderSchema.parse(second.body).id).toBe(order.id);
    expect(order).toMatchObject({ planName: plan.name, amountVnd: priceVnd, bank, status: 'PENDING' });
    expect(studioBillingSchema.parse((await summary(studio.cookie).expect(200)).body).currentPlan).toBeNull();
    expect(studioBillingSchema.parse((await summary(other.cookie).expect(200)).body).orders).toEqual([]);
    await t.prisma.user.update({ where: { id: other.userId }, data: { role: 'STAFF' } });
    await summary(other.cookie).expect(403);
    await create(other.cookie).expect(403);
    await request(t.http()).get(paymentsPath).set('Cookie', studio.cookie).expect(401);
    await request(t.http()).put(`${paymentsPath}/${order.id}/review`).set('Cookie', studio.cookie).send({ status: 'APPROVED' }).expect(401);

    await saveBank({ ...bank, accountNumber: '00987654321' }).expect(200);
    await t.prisma.plan.update({ where: { code: plan.code }, data: { priceVnd: 499_000, name: 'Studio mới', isActive: false } });
    const [approvedResponse, repeatedResponse] = await Promise.all([
      review(order.id, { status: 'APPROVED' }).expect(200),
      review(order.id, { status: 'APPROVED' }).expect(200),
    ]);
    const approved = adminTransferOrderSchema.parse(approvedResponse.body);
    const same = adminTransferOrderSchema.parse(repeatedResponse.body);
    expect(approved).toEqual(same);
    expect(approved).toMatchObject({ status: 'APPROVED', reviewerEmail: 'billing-admin@test.vn', bank, amountVnd: priceVnd, planName: plan.name });
    const active = studioBillingSchema.parse((await summary(studio.cookie).expect(200)).body);
    expect(active.currentPlan?.code).toBe(plan.code);
    expect(active.planExpiresAt).toBe(approved.activatedUntil);
    expect(Date.parse(active.planExpiresAt ?? '') - Date.parse(approved.reviewedAt ?? '')).toBeGreaterThanOrEqual(365 * 86_400_000);
    expect(active.orders).toHaveLength(1);
    await review(order.id, { status: 'REJECTED', reason: 'Xử lý lại' }).expect(409);

    // Gửi lại đúng yêu cầu đã tạo đơn vẫn trả cùng đơn sau khi chốt.
    const replay = await create(studio.cookie, { ...body, requestId: order.id }).expect(201);
    expect(transferOrderSchema.parse(replay.body)).toMatchObject({ id: order.id, status: 'APPROVED' });
  });

  it('chỉ nhận giá hiện tại, giữ hạn cũ khi từ chối và cộng một năm khi gia hạn cùng gói', async () => {
    const paid = await t.prisma.plan.create({ data: plan });
    const different = await t.prisma.plan.create({ data: { ...plan, code: 'pro', name: 'Pro' } });
    const { cookie, studioId } = await registerStudio(t);
    await create(cookie).expect(409);
    await request(t.http()).get(`${paymentsPath}/settings`).set('Cookie', adminCookie).expect(200, { bank: null });
    await saveBank().expect(200);
    await create(cookie, { requestId: randomUUID(), planCode: plan.code, priceVnd: 1000 }).expect(409);

    const expiry = new Date('2092-02-29T03:30:00.000Z');
    await t.prisma.studio.update({ where: { id: studioId }, data: { planId: paid.id, planExpiresAt: expiry } });
    const order = transferOrderSchema.parse((await create(cookie).expect(201)).body);
    await create(cookie, { requestId: randomUUID(), planCode: different.code, priceVnd }).expect(409);
    await review(order.id, { status: 'REJECTED', reason: 'Chưa nhận được tiền' }).expect(200);
    expect(studioBillingSchema.parse((await summary(cookie).expect(200)).body).planExpiresAt).toBe(expiry.toISOString());

    const renewal = transferOrderSchema.parse((await create(cookie).expect(201)).body);
    const done = await review(renewal.id, { status: 'APPROVED' }).expect(200);
    expect(adminTransferOrderSchema.parse(done.body).activatedUntil).toBe('2093-02-28T03:30:00.000Z');
    const entries = (await request(t.http()).get(paymentsPath).set('Cookie', adminCookie).expect(200)).body as unknown;
    expect(adminTransferOrderSchema.array().parse(entries).map((entry) => entry.status)).toEqual(['APPROVED', 'REJECTED']);

    const change = await create(cookie, { requestId: randomUUID(), planCode: different.code, priceVnd }).expect(201);
    const changed = await review(transferOrderSchema.parse(change.body).id, { status: 'APPROVED' }).expect(200);
    const active = studioBillingSchema.parse((await summary(cookie).expect(200)).body);
    expect(active.currentPlan?.code).toBe(different.code);
    expect(active.planExpiresAt).toBe(adminTransferOrderSchema.parse(changed.body).activatedUntil);
    expect(Date.parse(active.planExpiresAt ?? '')).toBeLessThan(expiry.getTime());
  });
});

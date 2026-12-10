import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import request from 'supertest';
import { STORAGE_NOTICE_MS, studioNotificationsSchema, type NotificationCursor, type ReadNotification } from '@trap-anh/shared';
import { createSentAlbum, createTestApp, guest, registerStudio, sessionCookieFrom, type TestApp } from '../app.js';
import { StoragePurgeService } from '../../src/storage/storage-purge.service.js';

const endpoint = '/api/studio/notifications';
let t: TestApp;
let owner: Awaited<ReturnType<typeof registerStudio>>;

beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await t.reset();
  owner = await registerStudio(t);
});
afterAll(async () => {
  await t?.close();
});

async function inbox(cookie = owner.cookie, cursor?: NotificationCursor) {
  const res = await request(t.http()).get(endpoint).set('Cookie', cookie).query(cursor ?? {}).expect(200);
  return studioNotificationsSchema.parse(res.body);
}

const read = (item: ReadNotification, cookie = owner.cookie) => request(t.http())
  .post(`${endpoint}/read`).set('Cookie', cookie).send({ key: item.key, revision: item.revision }).expect(204);

it('chỉ báo một lần khi hai khách cùng chốt, báo lại khi khách chốt sau khi mở lại', async () => {
  const album = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
  const first = guest(t, album.publicToken);
  const second = guest(t, album.publicToken, '203.0.113.11');
  await first.join('Cô dâu').expect(201);
  await second.join('Chú rể').expect(201);
  await first.submit().expect(422);
  expect(await inbox()).toMatchObject({ items: [], unreadCount: 0 });
  await first.pick(album.photoIds[0] ?? '').expect(204);
  await Promise.all([first.submit().expect(200), second.submit().expect(200)]);

  const notice = (await inbox()).items[0]!;
  expect(notice).toMatchObject({ albumId: album.id, kind: 'SUBMITTED', pickedCount: 1, unread: true });
  expect(await inbox()).toMatchObject({ items: [notice], unreadCount: 1 });

  const other = await registerStudio(t);
  expect(await inbox(other.cookie)).toMatchObject({ items: [], unreadCount: 0 });
  await read(notice, other.cookie);
  expect(await t.prisma.studioNotificationRead.count()).toBe(0);
  await request(t.http()).get(endpoint).expect(401);

  const { passwordHash } = await t.prisma.user.findUniqueOrThrow({ where: { id: owner.userId } });
  const staff = await t.prisma.user.create({
    data: { studioId: owner.studioId, email: 'staff@test.vn', role: 'STAFF', passwordHash },
  });
  const login = await request(t.http()).post('/api/auth/login')
    .send({ email: staff.email, password: 'mat-khau-test-123' }).expect(200);
  const staffCookie = sessionCookieFrom(login.headers['set-cookie']);
  await read(notice);
  expect(await inbox()).toMatchObject({ items: [{ ...notice, unread: false }], unreadCount: 0 });
  expect((await inbox(staffCookie)).unreadCount).toBe(1);

  await request(t.http()).post(`/api/albums/${album.id}/unlock`).set('Cookie', owner.cookie).expect(200);
  await first.submit().expect(200);
  const resubmitted = await inbox();
  expect(resubmitted.items).toHaveLength(2);
  expect(resubmitted.items[0]).toMatchObject({ kind: 'SUBMITTED', unread: true });
  expect(resubmitted.items[0]?.key).not.toBe(notice.key);
});

it('gộp góp ý đồng thời theo album và giữ góp ý đến sau ở trạng thái chưa đọc', async () => {
  const album = await createSentAlbum(t, owner.cookie, { photoCount: 2 });
  const one = guest(t, album.publicToken);
  const two = guest(t, album.publicToken, '203.0.113.11');
  const [first, second] = album.photoIds as [string, string];
  await one.join('Cô dâu').expect(201);
  await two.join('Chú rể').expect(201);
  await Promise.all([
    one.comment(first, { body: 'Góp ý ảnh đầu' }).expect(201),
    two.comment(second, { tags: ['Xoá phông'] }).expect(201),
  ]);

  const notice = (await inbox()).items[0]!;
  expect(await inbox()).toMatchObject({ items: [notice], unreadCount: 1 });
  expect(notice).toMatchObject({ kind: 'COMMENT', revision: 2 });
  await one.comment(second, { body: 'Góp ý thêm' }).expect(201);
  await read(notice);
  expect(await inbox()).toMatchObject({
    items: [{ key: notice.key, revision: 3, unread: true, photoId: second, fileName: 'IMG_0002.png' }],
    unreadCount: 1,
  });

  await request(t.http()).post(`${endpoint}/read-all`).set('Cookie', owner.cookie).expect(204);
  expect((await inbox()).unreadCount).toBe(0);
});

it('hiện cùng ngày dọn file với chi tiết album và gỡ cảnh báo khi gia hạn', async () => {
  const album = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
  const now = new Date();
  const expiredAt = new Date(now.getTime() - 45 * 86_400_000);
  await t.prisma.album.update({
    where: { id: album.id },
    data: { storageExpiresAt: expiredAt, updatedAt: expiredAt },
  });

  const cleanup = t.app.get(StoragePurgeService);
  await cleanup.run(now);
  const eligibleAt = new Date(now.getTime() + STORAGE_NOTICE_MS).toISOString();
  const notice = (await inbox()).items[0]!;
  expect(notice).toMatchObject({ kind: 'STORAGE', albumId: album.id, eligibleAt, unread: true });
  const detail = await request(t.http()).get(`/api/albums/${album.id}`).set('Cookie', owner.cookie).expect(200);
  expect(detail.body).toMatchObject({ storageCleanup: { state: 'scheduled', eligibleAt } });
  await read(notice);
  expect((await inbox()).unreadCount).toBe(0);

  await request(t.http()).patch(`/api/albums/${album.id}`).set('Cookie', owner.cookie)
    .send({ storageExpiresAt: new Date(now.getTime() + STORAGE_NOTICE_MS).toISOString() }).expect(200);
  expect(await inbox()).toMatchObject({ items: [], unreadCount: 0 });
});

it('phân trang ổn định khi các mục cùng thời điểm và đánh dấu được cả các trang chưa mở', async () => {
  const album = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
  const occurredAt = new Date();
  await t.prisma.studioNotification.createMany({
    data: Array.from({ length: 32 }, () => ({ albumId: album.id, kind: 'SUBMITTED', occurredAt, pickedCount: 1 })),
  });
  const page1 = await inbox();
  expect(page1.items).toHaveLength(30);
  expect(page1.unreadCount).toBe(32);
  expect(page1.nextCursor).toBeTruthy();
  const page2 = await inbox(owner.cookie, page1.nextCursor!);
  expect(page2.items).toHaveLength(2);
  expect(page2.nextCursor).toBeNull();
  expect(new Set([...page1.items, ...page2.items].map((item) => item.key)).size).toBe(32);

  await request(t.http()).post(`${endpoint}/read-all`).set('Cookie', owner.cookie).expect(204);
  expect((await inbox()).unreadCount).toBe(0);
});

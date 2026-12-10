import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Comment } from '@trap-anh/shared';
import { AlbumEmailTransport } from '../../src/album-email/album-email.transport.js';
import { AlbumEmailWorker } from '../../src/album-email/album-email-worker.service.js';
import { ENV, type Env } from '../../src/config/env.js';
import { createSentAlbum, createTestApp, guest, registerStudio, type SentAlbum, type TestApp } from '../app.js';

const ORIGIN = 'https://albums.test.vn';
const DAY = 86_400_000;
const MINUTE = 60_000;
let t: TestApp;
let owner: Awaited<ReturnType<typeof registerStudio>>;
let worker: AlbumEmailWorker;
let transport: AlbumEmailTransport;

beforeAll(async () => {
  t = await createTestApp();
  worker = t.app.get(AlbumEmailWorker);
  transport = t.app.get(AlbumEmailTransport);
});
beforeEach(async () => {
  await t.reset();
  owner = await registerStudio(t);
  vi.spyOn(transport, 'origin', 'get').mockReturnValue(ORIGIN);
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await t?.close();
});

const subscribe = (g: ReturnType<typeof guest>, album: SentAlbum, email: string) =>
  g.agent.post(`/api/public/a/${album.publicToken}/email-subscription`).send({ email });
const studio = (path: string) => request(t.http()).post(path).set('Cookie', owner.cookie);
const action = (which: 'confirm' | 'unsubscribe', token: string) =>
  request(t.http()).post(`/api/album-email/${which}`).send({ token });

function tokenFrom(text: string, which: 'confirm' | 'unsubscribe'): string {
  const token = new RegExp(`#${which}=([a-zA-Z0-9_.-]+)`).exec(text)?.[1];
  if (!token) throw new Error('Không tìm thấy liên kết email');
  return token;
}

async function enroll(g: ReturnType<typeof guest>, album: SentAlbum, email: string, name: string) {
  await g.join(name).expect(201);
  await subscribe(g, album, email).expect(202);
}

it('xác nhận email theo album, giữ PIN và huỷ nhận bằng liên kết riêng', async () => {
  const send = vi.spyOn(transport, 'send').mockResolvedValue('sent');
  const album = await createSentAlbum(t, owner.cookie, {
    photoCount: 1,
    body: { pin: '1234', selectionDeadline: new Date(Date.now() + 6 * 60 * MINUTE).toISOString() },
  });
  const g = guest(t, album.publicToken);
  await subscribe(g, album, 'guest@test.vn').expect(401);
  await g.unlock('1234').expect(204);
  await subscribe(g, album, 'guest@test.vn').expect(401);
  expect((await g.view().expect(200)).body).toMatchObject({ emailNotificationsEnabled: true });
  await enroll(g, album, 'GUEST@test.vn', 'Cô dâu');
  await subscribe(g, album, 'guest@test.vn').expect(202);
  expect(await t.prisma.albumEmailSubscription.count()).toBe(1);

  await worker.run();
  await worker.run();
  expect(send).toHaveBeenCalledTimes(1);
  const verification = send.mock.calls[0]?.[0];
  expect(verification?.to).toBe('guest@test.vn');
  expect(verification?.text).not.toContain(album.publicToken);
  const token = tokenFrom(verification?.text ?? '', 'confirm');
  await action('unsubscribe', token).expect(410);
  await action('confirm', `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`).expect(410);
  await action('confirm', token).expect(200, { albumPath: `/a/${album.publicToken}` });
  await action('confirm', token).expect(200);
  await guest(t, album.publicToken).view().expect(401);

  await worker.run();
  expect(send.mock.calls[1]?.[0].to).toBe('guest@test.vn');
  expect(send.mock.calls[1]?.[0].subject).toContain('Sắp hết hạn chọn ảnh');
  await action('unsubscribe', tokenFrom(send.mock.calls[1]?.[0].text ?? '', 'unsubscribe')).expect(204);
  expect(await t.prisma.albumEmailSubscription.count()).toBe(0);
  await action('confirm', token).expect(410);
  await worker.run();
  expect(send).toHaveBeenCalledTimes(2);
});

it('dùng hạn mới khi studio gia hạn và bỏ qua nhắc chọn nếu khách chốt trước lúc gửi lại', async () => {
  const send = vi.spyOn(transport, 'send').mockResolvedValue('sent');
  const start = Date.now();
  const hour = 60 * MINUTE;
  const album = await createSentAlbum(t, owner.cookie, {
    photoCount: 1,
    body: { selectionDeadline: new Date(start + 2 * DAY).toISOString(), storageExpiresAt: new Date(start + 9 * DAY).toISOString() },
  });
  const g = guest(t, album.publicToken);
  await enroll(g, album, 'one@test.vn', 'Cô dâu');
  await worker.run();
  await action('confirm', tokenFrom(send.mock.calls[0]?.[0].text ?? '', 'confirm')).expect(200);
  send.mockClear().mockResolvedValueOnce('retry');

  await worker.run(new Date(start + DAY));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]?.[0].subject).toContain('Sắp hết hạn chọn ảnh');
  await g.pick(album.photoIds[0] ?? '').expect(204);
  await g.submit().expect(200);
  await worker.run(new Date(start + DAY + hour));
  expect(send).toHaveBeenCalledTimes(1);

  send.mockResolvedValueOnce('retry');
  await worker.run(new Date(start + 2 * DAY));
  expect(send.mock.calls[1]?.[0].subject).toContain('Sắp hết hạn mở album');
  const extended = new Date(start + 12 * DAY);
  await request(t.http()).patch(`/api/albums/${album.id}`).set('Cookie', owner.cookie)
    .send({ storageExpiresAt: extended.toISOString() }).expect(200);
  await worker.run(new Date(start + 2 * DAY + hour));
  expect(send).toHaveBeenCalledTimes(2);
  await worker.run(new Date(start + 5 * DAY));
  await worker.run(new Date(start + 5 * DAY + MINUTE));
  expect(send).toHaveBeenCalledTimes(3);
  expect(send.mock.calls[2]?.[0].subject).toContain('Sắp hết hạn mở album');
  expect(send.mock.calls[2]?.[0].text).toContain(
    new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(extended),
  );
});

it('báo mở lại mỗi lần chốt và chỉ báo phản hồi cho người viết góp ý được chọn', async () => {
  const send = vi.spyOn(transport, 'send').mockResolvedValue('sent');
  const album = await createSentAlbum(t, owner.cookie, { photoCount: 2 });
  const first = guest(t, album.publicToken);
  const second = guest(t, album.publicToken, '203.0.113.11');
  await enroll(first, album, 'one@test.vn', 'Cô dâu');
  await enroll(second, album, 'two@test.vn', 'Chú rể');
  await worker.run();
  for (const [message] of send.mock.calls) await action('confirm', tokenFrom(message.text, 'confirm')).expect(200);
  expect(send).toHaveBeenCalledTimes(2);
  send.mockClear();

  const [photo, otherPhoto] = album.photoIds as [string, string];
  const note = (await first.comment(photo, { body: 'Màu sáng hơn ạ' }).expect(201)).body as Comment;
  await second.comment(photo, { body: 'Giữ phông nền' }).expect(201);
  await studio(`/api/albums/${album.id}/photos/${otherPhoto}/comments`)
    .send({ body: 'Dạ', replyToId: note.id }).expect(404);
  await studio(`/api/albums/${album.id}/photos/${photo}/comments`)
    .send({ body: 'Tin nhắn chung' }).expect(201);
  const response = await studio(`/api/albums/${album.id}/photos/${photo}/comments`)
    .send({ body: 'Studio đã ghi lại yêu cầu', replyToId: note.id }).expect(201);
  const reply = response.body as Comment;
  expect(reply.replyToId).toBe(note.id);
  await worker.run();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]?.[0].to).toBe('one@test.vn');
  expect(send.mock.calls[0]?.[0].text).toContain(`/a/${album.publicToken}?photo=${photo}&comment=${reply.id}`);

  await first.pick(photo).expect(204);
  await first.submit().expect(200);
  const attempts = await Promise.all([
    studio(`/api/albums/${album.id}/unlock`),
    studio(`/api/albums/${album.id}/unlock`),
  ]);
  expect(attempts.map((result) => result.status).sort()).toEqual([200, 409]);
  await worker.run();
  expect(send.mock.calls.slice(1).map(([message]) => message.to).sort()).toEqual(['one@test.vn', 'two@test.vn']);
  expect(send.mock.calls[1]?.[0].subject).toContain('Studio đã mở lại album');

  await first.submit().expect(200);
  await studio(`/api/albums/${album.id}/unlock`).expect(200);
  await worker.run();
  expect(send).toHaveBeenCalledTimes(5);
});

it('bỏ link xác nhận hết hạn và bảo vệ lịch gửi bên ngoài bằng mã riêng', async () => {
  const send = vi.spyOn(transport, 'send').mockResolvedValue('sent');
  const album = await createSentAlbum(t, owner.cookie, { photoCount: 1 });
  await enroll(guest(t, album.publicToken), album, 'guest@test.vn', 'Khách');
  const env = t.app.get<Env>(ENV);
  env.ALBUM_EMAIL_CRON_SECRET = 'test-only-album-email-cron-secret-12345';
  try {
    const cron = () => request(t.http()).post('/api/album-email/run');
    await cron().expect(401);
    await cron().set('Authorization', 'Bearer incorrect').expect(401);
    await cron().set('Authorization', `Bearer ${env.ALBUM_EMAIL_CRON_SECRET}`).expect(204);
    const token = tokenFrom(send.mock.calls[0]?.[0].text ?? '', 'confirm');
    await t.prisma.albumEmailJob.updateMany({ data: { expiresAt: new Date(Date.now() - MINUTE) } });
    await action('confirm', token).expect(410);
  } finally {
    delete env.ALBUM_EMAIL_CRON_SECRET;
  }
});

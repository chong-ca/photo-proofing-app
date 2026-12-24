import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { AlbumDetail, PublicAlbum } from '@trap-anh/shared';
import { createSentAlbum, createTestApp, guest, registerStudio, type TestApp } from '../app.js';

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
  ({ cookie } = await registerStudio(t));
});
afterEach(() => {
  vi.useRealTimers();
});

const DAY = 86_400_000;
const status = async (albumId: string) => (await t.prisma.album.findUniqueOrThrow({ where: { id: albumId } })).status;

describe('khai tên người chọn', () => {
  it('người đầu tiên khai tên: 201, set cookie, album chuyển SELECTING', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    const res = await g.join('Cô dâu').expect(201);
    expect(res.body).toMatchObject({ displayName: 'Cô dâu' });
    expect(((res.headers['set-cookie'] as unknown as string[])[0] ?? '')).toMatch(new RegExp(`^pc_${a.id}=`));
    expect(await status(a.id)).toBe('SELECTING');
    expect(((await g.view().expect(200)).body as PublicAlbum).me?.displayName).toBe('Cô dâu');
  });

  it('tạo phiên khách không cần tên; cookie giữ định danh, không đổi tên đã khai', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    const created = await g.join().expect(201);
    expect((created.body as { displayName: string }).displayName).toMatch(/^Khách /);
    expect((await g.join().expect(200)).body).toEqual(created.body);
    await g.rename('Cô dâu').expect(200);
    const existing = await g.join().expect(200);
    expect(existing.body).toMatchObject({ id: (created.body as { id: string }).id, displayName: 'Cô dâu' });
    expect(await t.prisma.chooser.count({ where: { albumId: a.id } })).toBe(1);
    expect(((await g.view().expect(200)).body as PublicAlbum).me).toEqual(existing.body);
  });

  it('cookie thiết bị chỉ lưu dạng hash trong DB', async () => {
    const a = await createSentAlbum(t, cookie);
    const res = await guest(t, a.publicToken).join('Mẹ').expect(201);
    const token = ((res.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0]?.split('=')[1] ?? '';
    const row = await t.prisma.chooser.findFirstOrThrow({ where: { albumId: a.id } });
    expect(row.deviceTokenHash).not.toBe(token);
    expect(row.deviceTokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('trùng tên trong album thì tự thêm hậu tố (2), (3)', async () => {
    const a = await createSentAlbum(t, cookie);
    await guest(t, a.publicToken, '1.1.1.1').join('Mẹ').expect(201);
    const second = await guest(t, a.publicToken, '1.1.1.2').join('Mẹ').expect(201);
    const third = await guest(t, a.publicToken, '1.1.1.3').join('Mẹ').expect(201);
    expect([second.body, third.body].map((b) => (b as { displayName: string }).displayName)).toEqual(['Mẹ (2)', 'Mẹ (3)']);
  });

  it('thiết bị đã khai tên mà khai lại thì chỉ đổi tên (200), không tạo người mới', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    await g.join('Cô dâu').expect(201);
    const res = await g.join('Cô dâu Trang').expect(200);
    expect(res.body).toMatchObject({ displayName: 'Cô dâu Trang' });
    expect(await t.prisma.chooser.count()).toBe(1);
  });

  it('đổi tên trùng người khác thì nhận hậu tố; đổi về tên cũ của mình thì giữ nguyên', async () => {
    const a = await createSentAlbum(t, cookie);
    await guest(t, a.publicToken, '1.1.1.1').join('Bố').expect(201);
    const g = guest(t, a.publicToken, '1.1.1.2');
    await g.join('Chú rể').expect(201);
    expect((await g.rename('Bố').expect(200)).body).toMatchObject({ displayName: 'Bố (2)' });
    expect((await g.rename('Bố (2)').expect(200)).body).toMatchObject({ displayName: 'Bố (2)' });
  });

  it('chưa khai tên mà đổi tên trả 401 needsName', async () => {
    const a = await createSentAlbum(t, cookie);
    const res = await guest(t, a.publicToken).rename('X').expect(401);
    expect(res.body).toMatchObject({ needsName: true });
  });

  it.each([
    ['rỗng', '   '],
    ['41 ký tự', 'a'.repeat(41)],
  ])('tên %s trả 400', async (_, name) => {
    const a = await createSentAlbum(t, cookie);
    await guest(t, a.publicToken).join(name).expect(400);
  });

  it('cookie người chọn của album A không có tác dụng ở album B', async () => {
    const a = await createSentAlbum(t, cookie);
    const b = await createSentAlbum(t, cookie);
    const res = await guest(t, a.publicToken).join('Cô dâu').expect(201);
    const chooserCookie = ((res.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0] ?? '';
    const forged = chooserCookie.replace(`pc_${a.id}`, `pc_${b.id}`);
    await request(t.http())
      .put(`/api/public/a/${b.publicToken}/picks/${b.photoIds[0]}`)
      .set('Cookie', forged)
      .expect(401);
  });
});

describe('chọn ảnh', () => {
  it('chọn, chọn lại (idempotent), bỏ chọn, bỏ lần nữa (idempotent)', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    await g.join('Cô dâu').expect(201);
    const photo = a.photoIds[0] ?? '';

    await g.pick(photo).expect(204);
    await g.pick(photo).expect(204);
    let view = (await g.view()).body as PublicAlbum;
    expect(view.pickedCount).toBe(1);
    expect(view.photos.find((p) => p.id === photo)?.pickedBy).toEqual([view.me?.id]);

    await g.unpick(photo).expect(204);
    await g.unpick(photo).expect(204);
    view = (await g.view()).body as PublicAlbum;
    expect(view.pickedCount).toBe(0);
  });

  it('chưa khai tên thì chọn trả 401 needsName', async () => {
    const a = await createSentAlbum(t, cookie);
    const res = await guest(t, a.publicToken).pick(a.photoIds[0] ?? '').expect(401);
    expect(res.body).toMatchObject({ needsName: true });
  });

  it('ảnh của album khác trả 404; id sai định dạng trả 400', async () => {
    const a = await createSentAlbum(t, cookie);
    const b = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.pick(b.photoIds[0] ?? '').expect(404);
    await g.pick('abc').expect(400);
  });

  it('vượt quota vẫn chọn được: khách tự cân nhắc, chỉ bị chặn lúc chốt', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 3, body: { quota: 2 } });
    const g = guest(t, a.publicToken);
    await g.join('Cô dâu').expect(201);
    for (const id of a.photoIds) await g.pick(id).expect(204);
    expect(((await g.view()).body as PublicAlbum).pickedCount).toBe(3);
  });

  it('quota tính trên ảnh khác nhau của cả nhà: chọn trùng ảnh người khác đã chọn không tốn slot', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 3, body: { quota: 2 } });
    const bride = guest(t, a.publicToken, '1.1.1.1');
    const mom = guest(t, a.publicToken, '1.1.1.2');
    await bride.join('Cô dâu').expect(201);
    await mom.join('Mẹ').expect(201);
    const [p1, p2] = a.photoIds as [string, string, string];

    await bride.pick(p1).expect(204);
    await bride.pick(p2).expect(204);
    await mom.pick(p1).expect(204);

    const view = (await mom.view()).body as PublicAlbum;
    expect(view.pickedCount).toBe(2);
    expect(view.photos.find((p) => p.id === p1)?.pickedBy).toHaveLength(2);
    await mom.submit().expect(200);
  });

  it('nhiều người cùng chọn ảnh khác nhau khi đã đủ quota: đều được lưu, đếm đúng', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 6, body: { quota: 1 } });
    const guests = await Promise.all(
      a.photoIds.map(async (_, i) => {
        const g = guest(t, a.publicToken, `10.0.0.${i + 1}`);
        await g.join(`Người ${i + 1}`).expect(201);
        return g;
      }),
    );
    const results = await Promise.all(guests.map((g, i) => g.pick(a.photoIds[i] ?? '')));
    expect(results.map((r) => r.status)).toEqual(Array<number>(6).fill(204));
    expect(await t.prisma.pick.count()).toBe(6);
  });

  it('không có quota thì chọn bao nhiêu cũng được', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 4 });
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    for (const id of a.photoIds) await g.pick(id).expect(204);
  });

  it('quá hạn chọn: chọn/bỏ chọn trả 403; vẫn xem được, view báo deadline-passed', async () => {
    const deadline = new Date(Date.now() + DAY);
    const a = await createSentAlbum(t, cookie, { body: { selectionDeadline: deadline.toISOString() } });
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.pick(a.photoIds[0] ?? '').expect(204);

    vi.useFakeTimers({ toFake: ['Date'], now: deadline.getTime() });
    await g.pick(a.photoIds[1] ?? '').expect(403);
    await g.unpick(a.photoIds[0] ?? '').expect(403);
    const view = (await g.view().expect(200)).body as PublicAlbum;
    expect(view).toMatchObject({ selectionOpen: false, closedReason: 'deadline-passed' });
  });

  it('studio gia hạn thì khách chọn tiếp được', async () => {
    const a = await createSentAlbum(t, cookie, { body: { selectionDeadline: new Date(Date.now() + DAY).toISOString() } });
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * DAY });
    await g.pick(a.photoIds[0] ?? '').expect(403);
    await request(t.http())
      .patch(`/api/albums/${a.id}`)
      .set('Cookie', cookie)
      .send({ selectionDeadline: new Date(Date.now() + 5 * DAY).toISOString() })
      .expect(200);
    await g.pick(a.photoIds[0] ?? '').expect(204);
  });
});

describe('chốt', () => {
  it('lưu ảnh in cùng lần chốt, tách riêng ảnh thả tim và giữ nhãn khi bỏ tim', async () => {
    const a = await createSentAlbum(t, cookie, { body: { quota: 2, gatePhotoCount: 1, tablePhotoCount: 2 } });
    const [first, second, unpicked] = a.photoIds as [string, string, string];
    const g = guest(t, a.publicToken);
    const other = guest(t, a.publicToken, '203.0.113.11');
    await g.join('Cô dâu').expect(201);
    await other.join('Chú rể').expect(201);
    await g.pick(first).expect(204);
    await other.pick(second).expect(204);

    await g.submit({ printSelection: { gatePhotoIds: [first, second], tablePhotoIds: [] } }).expect(422);
    await g.submit({ printSelection: { gatePhotoIds: [first], tablePhotoIds: ['00000000-0000-4000-8000-000000000001'] } }).expect(422);
    expect(await status(a.id)).toBe('SELECTING');
    expect(await t.prisma.photo.count({ where: { albumId: a.id, OR: [{ gatePrint: true }, { tablePrint: true }] } })).toBe(0);

    const selection = { gatePhotoIds: [second], tablePhotoIds: [second, unpicked] };
    const submitted = await g.submit({ printSelection: selection }).expect(200);
    expect(submitted.body).toMatchObject({ pickedCount: 2 });
    await other.submit({ printSelection: { gatePhotoIds: [], tablePhotoIds: [] } }).expect(200);
    const detail = (await request(t.http()).get(`/api/albums/${a.id}`).set('Cookie', cookie).expect(200)).body as AlbumDetail;
    expect(detail.photos.find((photo) => photo.id === second)).toMatchObject({ gatePrint: true, tablePrint: true });
    expect(detail.photos.find((photo) => photo.id === unpicked)).toMatchObject({ gatePrint: false, tablePrint: true, pickedBy: [] });

    const { viewOnlyToken } = (await g.view().expect(200)).body as PublicAlbum;
    const readOnly = (await guest(t, viewOnlyToken ?? '').view().expect(200)).body as PublicAlbum;
    expect(readOnly.gatePhotoCount).toBeUndefined();
    expect(readOnly.photos.find((photo) => photo.id === second)?.gatePrint).toBeUndefined();

    await request(t.http()).post(`/api/albums/${a.id}/unlock`).set('Cookie', cookie).expect(200);
    await other.unpick(second).expect(204);
    const reopened = (await g.view().expect(200)).body as PublicAlbum;
    expect(reopened.photos.find((photo) => photo.id === second)).toMatchObject({ gatePrint: true, tablePrint: true, pickedBy: [] });
  });

  it('đánh dấu ảnh in khi chưa thả tim, giới hạn riêng khi bấm đồng thời và cho chốt ảnh in', async () => {
    const album = await createSentAlbum(t, cookie, { body: { quota: 2, gatePhotoCount: 1, tablePhotoCount: 1 } });
    const [first, second] = album.photoIds as [string, string];
    const g = guest(t, album.publicToken);
    const other = guest(t, album.publicToken, '203.0.113.11');
    await g.markPrint(first, 'gate', true).expect(401);
    await g.join('Cô dâu').expect(201);
    await other.join('Chú rể').expect(201);
    const results = await Promise.all([g.markPrint(first, 'gate', true), other.markPrint(second, 'gate', true)]);
    expect(results.map((response) => response.status).sort()).toEqual([204, 422]);
    const winner = results[0]?.status === 204 ? first : second;
    await g.markPrint(winner, 'gate', true).expect(204);
    await g.markPrint(winner, 'table', true).expect(204);
    const view = (await g.view()).body as PublicAlbum;
    expect(view.pickedCount).toBe(0);
    expect(view.photos.find((photo) => photo.id === winner)).toMatchObject({ pickedBy: [], gatePrint: true, tablePrint: true });
    await request(t.http()).patch(`/api/albums/${album.id}`).set('Cookie', cookie).send({ tablePhotoCount: 0 }).expect(200);
    await g.submit().expect(422);
    await g.markPrint(winner, 'table', false).expect(204);
    expect((await g.submit().expect(200)).body).toMatchObject({ pickedCount: 0 });
    expect(await status(album.id)).toBe('SUBMITTED');
    await g.markPrint(winner, 'gate', false).expect(423);
    const notifications = await request(t.http()).get('/api/studio/notifications').set('Cookie', cookie).expect(200);
    const { items } = notifications.body as { items: { kind: string; pickedCount?: number }[] };
    expect(items.some((item) => item.kind === 'SUBMITTED' && item.pickedCount === 0)).toBe(true);
  });

  it('chưa chọn ảnh nào thì chốt trả 422, album vẫn mở', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.submit().expect(422);
    expect(await status(a.id)).toBe('SELECTING');
  });

  it('vượt quota thì không chốt được (422), báo số ảnh cần bỏ bớt; bỏ bớt rồi chốt được', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 4, body: { quota: 2 } });
    const g = guest(t, a.publicToken);
    await g.join('Cô dâu').expect(201);
    for (const id of a.photoIds) await g.pick(id).expect(204);

    const res = await g.submit().expect(422);
    expect((res.body as { message: string }).message).toBe('Đã chọn 4 ảnh, gói 2 ảnh. Bỏ bớt 2 ảnh để chốt.');
    expect(await status(a.id)).toBe('SELECTING');

    await g.unpick(a.photoIds[0] ?? '').expect(204);
    await g.submit().expect(422);
    await g.unpick(a.photoIds[1] ?? '').expect(204);
    const ok = await g.submit().expect(200);
    expect((ok.body as { pickedCount: number }).pickedCount).toBe(2);
  });

  it('chọn ít hơn quota vẫn chốt được', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 3, body: { quota: 5 } });
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.pick(a.photoIds[0] ?? '').expect(204);
    await g.submit().expect(200);
  });

  it('chốt: SUBMITTED + khoá; cả nhà không chọn/bỏ được nữa (423)', async () => {
    const a = await createSentAlbum(t, cookie);
    const bride = guest(t, a.publicToken, '1.1.1.1');
    const mom = guest(t, a.publicToken, '1.1.1.2');
    await bride.join('Cô dâu').expect(201);
    await mom.join('Mẹ').expect(201);
    await bride.pick(a.photoIds[0] ?? '').expect(204);
    await mom.pick(a.photoIds[1] ?? '').expect(204);

    const res = await mom.submit().expect(200);
    expect(res.body).toMatchObject({ pickedCount: 2 });
    const row = await t.prisma.album.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.status).toBe('SUBMITTED');
    expect(row.lockedAt).not.toBeNull();

    await bride.pick(a.photoIds[2] ?? '').expect(423);
    await bride.unpick(a.photoIds[0] ?? '').expect(423);
    const view = (await bride.view().expect(200)).body as PublicAlbum;
    expect(view).toMatchObject({ selectionOpen: false, closedReason: 'submitted' });
  });

  it('chốt lại lần nữa trả 200 với cùng thời điểm chốt', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.pick(a.photoIds[0] ?? '').expect(204);
    const first = (await g.submit().expect(200)).body as { submittedAt: string };
    const again = (await g.submit().expect(200)).body as { submittedAt: string };
    expect(again.submittedAt).toBe(first.submittedAt);
  });

  it('chốt và chọn ảnh đồng thời: không có lượt chọn nào lọt vào sau khi đã chốt', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 5 });
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.pick(a.photoIds[0] ?? '').expect(204);
    const [submit, ...picks] = await Promise.all([g.submit(), ...a.photoIds.slice(1).map((id) => g.pick(id))]);
    expect(submit.status).toBe(200);
    const picked = 1 + picks.filter((r) => r.status === 204).length;
    expect((submit.body as { pickedCount: number }).pickedCount).toBe(picked);
    expect(await t.prisma.pick.count()).toBe(picked);
  });

  it('quá hạn thì không chốt được (403)', async () => {
    const deadline = new Date(Date.now() + DAY);
    const a = await createSentAlbum(t, cookie, { body: { selectionDeadline: deadline.toISOString() } });
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.pick(a.photoIds[0] ?? '').expect(204);
    vi.useFakeTimers({ toFake: ['Date'], now: deadline.getTime() + 1 });
    await g.submit().expect(403);
  });

  it('chưa khai tên thì không chốt được (401)', async () => {
    const a = await createSentAlbum(t, cookie);
    await guest(t, a.publicToken).submit().expect(401);
  });
});

describe('studio: gửi và mở khoá', () => {
  it('gửi album chưa có ảnh trả 422; gửi lại album đã gửi trả 409', async () => {
    const res = await request(t.http()).post('/api/albums').set('Cookie', cookie).send({ code: 'E', title: 'e' }).expect(201);
    const id = (res.body as AlbumDetail).id;
    await request(t.http()).post(`/api/albums/${id}/send`).set('Cookie', cookie).expect(422);

    const a = await createSentAlbum(t, cookie);
    await request(t.http()).post(`/api/albums/${a.id}/send`).set('Cookie', cookie).expect(409);
  });

  it('mở khoá sau khi chốt: về SELECTING, giữ lựa chọn cũ, khách chọn tiếp được', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.pick(a.photoIds[0] ?? '').expect(204);
    await g.submit().expect(200);

    const res = await request(t.http()).post(`/api/albums/${a.id}/unlock`).set('Cookie', cookie).expect(200);
    expect((res.body as AlbumDetail).status).toBe('SELECTING');
    await g.pick(a.photoIds[1] ?? '').expect(204);
    expect(((await g.view()).body as PublicAlbum).pickedCount).toBe(2);
  });

  it('mở khoá album đang mở trả 409; album studio khác trả 404', async () => {
    const a = await createSentAlbum(t, cookie);
    await request(t.http()).post(`/api/albums/${a.id}/unlock`).set('Cookie', cookie).expect(409);
    const other = await registerStudio(t);
    await request(t.http()).post(`/api/albums/${a.id}/unlock`).set('Cookie', other.cookie).expect(404);
    await request(t.http()).post(`/api/albums/${a.id}/send`).set('Cookie', other.cookie).expect(404);
  });

  it('album đã sang EDITING thì không mở lại được', async () => {
    const a = await createSentAlbum(t, cookie);
    await t.prisma.album.update({ where: { id: a.id }, data: { status: 'EDITING', lockedAt: new Date() } });
    await request(t.http()).post(`/api/albums/${a.id}/unlock`).set('Cookie', cookie).expect(409);
  });
});

describe('studio: khoá thủ công', () => {
  const lock = (albumId: string, c = cookie) => request(t.http()).post(`/api/albums/${albumId}/lock`).set('Cookie', c);
  const unlock = (albumId: string) => request(t.http()).post(`/api/albums/${albumId}/unlock`).set('Cookie', cookie);

  it('khoá album đang chọn: khách xem được nhưng chọn, bỏ chọn, góp ý, chốt đều 423', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    await g.join('Mẹ').expect(201);
    await g.pick(a.photoIds[0] ?? '').expect(204);

    const res = await lock(a.id).expect(200);
    expect(res.body as AlbumDetail).toMatchObject({ status: 'SELECTING' });
    expect((res.body as AlbumDetail).lockedAt).not.toBeNull();

    const view = (await g.view().expect(200)).body as PublicAlbum;
    expect(view).toMatchObject({ selectionOpen: false, closedReason: 'locked' });
    await g.pick(a.photoIds[1] ?? '').expect(423);
    await g.unpick(a.photoIds[0] ?? '').expect(423);
    await g.comment(a.photoIds[0] ?? '', { body: 'sáng hơn' }).expect(423);
    await g.submit().expect(423);
  });

  it('mở khoá: album SELECTING vẫn là SELECTING, khách chọn tiếp được', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    await g.join('Mẹ').expect(201);
    await lock(a.id).expect(200);

    const res = await unlock(a.id).expect(200);
    expect(res.body as AlbumDetail).toMatchObject({ status: 'SELECTING', lockedAt: null });
    await g.pick(a.photoIds[0] ?? '').expect(204);
  });

  it('khoá khi chưa ai vào chọn (SENT): mở khoá xong vẫn là SENT', async () => {
    const a = await createSentAlbum(t, cookie);
    await lock(a.id).expect(200);
    expect(await status(a.id)).toBe('SENT');
    const res = await unlock(a.id).expect(200);
    expect(res.body as AlbumDetail).toMatchObject({ status: 'SENT', lockedAt: null });
  });

  it('khoá lần hai trả 409 và không đổi thời điểm khoá', async () => {
    const a = await createSentAlbum(t, cookie);
    const first = (await lock(a.id).expect(200)).body as AlbumDetail;
    await lock(a.id).expect(409);
    const row = await t.prisma.album.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.lockedAt?.toISOString()).toBe(first.lockedAt);
  });

  it('hai lần bấm khoá đồng thời: đúng một lần 200, lần kia 409', async () => {
    const a = await createSentAlbum(t, cookie);
    const codes = (await Promise.all([lock(a.id), lock(a.id)])).map((r) => r.status).sort();
    expect(codes).toEqual([200, 409]);
  });

  it.each(['DRAFT', 'SUBMITTED', 'EDITING', 'DELIVERED'] as const)('album %s không khoá thủ công được (409)', async (s) => {
    const a = await createSentAlbum(t, cookie);
    await t.prisma.album.update({ where: { id: a.id }, data: { status: s } });
    await lock(a.id).expect(409);
    expect((await t.prisma.album.findUniqueOrThrow({ where: { id: a.id } })).lockedAt).toBeNull();
  });

  it('album studio khác trả 404; id sai dạng trả 400', async () => {
    const a = await createSentAlbum(t, cookie);
    const other = await registerStudio(t);
    await lock(a.id, other.cookie).expect(404);
    await lock('khong-phai-uuid').expect(400);
  });
});

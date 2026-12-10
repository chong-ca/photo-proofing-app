import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSentAlbum, createTestApp, guest, registerStudio, type TestApp } from '../app.js';

let app: TestApp;
beforeAll(async () => { app = await createTestApp(); });
beforeEach(async () => { await app.reset(); });
afterAll(async () => { await app?.close(); });

describe('yêu cầu mua thêm ảnh', () => {
  it('gộp hai yêu cầu đồng thời, báo giá và chỉ tăng gói một lần khi xác nhận trùng', async () => {
    const { cookie } = await registerStudio(app);
    const otherStudio = await registerStudio(app);
    const album = await createSentAlbum(app, cookie, { photoCount: 2, body: { quota: 1 } });
    const first = guest(app, album.publicToken);
    const second = guest(app, album.publicToken);
    const path = `/api/public/a/${album.publicToken}/extra-photo-request`;
    await first.agent.post(path).expect(401);
    await first.join('Linh').expect(201);
    await second.join('Nam').expect(201);
    await first.agent.post(path).expect(422);
    await first.pick(album.photoIds[0]!).expect(204);
    await second.pick(album.photoIds[1]!).expect(204);
    const [a, b] = await Promise.all([
      first.agent.post(path).expect(200),
      second.agent.post(path).expect(200),
    ]);
    expect(a.body).toEqual(b.body);
    expect(a.body).toMatchObject({ quantity: 1, status: 'PENDING', amount: null });
    const { id } = a.body as { id: string };
    const studioPath = `/api/albums/${album.id}/extra-photo-requests/${id}`;
    await first.submit().expect(422);
    await request(app.http()).patch(studioPath).set('Cookie', otherStudio.cookie)
      .send({ action: 'quote', amount: 150_000 }).expect(404);
    await request(app.http()).patch(studioPath).set('Cookie', cookie)
      .send({ action: 'approve', amount: 150_000 }).expect(409);
    await request(app.http()).get('/api/studio/notifications').set('Cookie', cookie).expect(200)
      .expect(({ body }: { body: unknown }) => {
        expect(body).toMatchObject({
          items: [{ kind: 'EXTRA_PHOTOS', albumId: album.id, pickedCount: 1 }],
        });
      });
    await request(app.http()).patch(studioPath).set('Cookie', cookie)
      .send({ action: 'quote', amount: 150_000 }).expect(200);
    expect((await first.view().expect(200)).body).toMatchObject({
      quota: 1, extraPhotoRequest: { status: 'QUOTED', amount: 150_000 },
    });
    await request(app.http()).patch(studioPath).set('Cookie', cookie)
      .send({ action: 'approve', amount: 100_000 }).expect(409);
    const approve = () => request(app.http()).patch(studioPath).set('Cookie', cookie)
      .send({ action: 'approve', amount: 150_000 }).expect(200);
    const approvals = await Promise.all([approve(), approve()]);
    for (const result of approvals) {
      expect(result.body).toMatchObject({ quota: 2, request: { status: 'APPROVED', quantity: 1 } });
    }
    await first.submit().expect(200);
  });

  it('khách vẫn chốt được khi giảm về đúng gói và yêu cầu đang chờ được hủy', async () => {
    const { cookie } = await registerStudio(app);
    const album = await createSentAlbum(app, cookie, { photoCount: 2, body: { quota: 1 } });
    const customer = guest(app, album.publicToken);
    await customer.join('Linh').expect(201);
    for (const photoId of album.photoIds) await customer.pick(photoId).expect(204);
    const response = await customer.agent.post(`/api/public/a/${album.publicToken}/extra-photo-request`).expect(200);
    const { id } = response.body as { id: string };

    await customer.unpick(album.photoIds[1]!).expect(204);
    await customer.submit().expect(200);
    expect((await customer.view().expect(200)).body).toMatchObject({
      quota: 1, status: 'SUBMITTED', extraPhotoRequest: { id, status: 'CANCELLED' },
    });
    await request(app.http()).patch(`/api/albums/${album.id}/extra-photo-requests/${id}`)
      .set('Cookie', cookie).send({ action: 'approve', amount: 0 }).expect(409);
  });
});

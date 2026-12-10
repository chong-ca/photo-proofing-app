import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import request from 'supertest';
import type { PublicAlbum } from '@trap-anh/shared';
import { createSentAlbum, createTestApp, guest, plainPng, registerStudio, uploadEdited, type TestApp } from '../app.js';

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

it('duyệt đúng phiên bản, gửi lại ảnh đã thay và chỉ tải được bản chỉnh đã giao', async () => {
  const a = await createSentAlbum(t, cookie, { photoCount: 1, body: { pin: '2468' } });
  const g = guest(t, a.publicToken);
  const studio = `/api/albums/${a.id}`;
  const review = `${studio}/proof-review`;
  const decide = (id: string) => g.agent.put(`/api/public/a/${a.publicToken}/proof-review/${id}`);
  const deliver = () => request(t.http()).post(`${studio}/deliver`).set('Cookie', cookie);
  const send = (id: string) => request(t.http()).post(`${review}/send`).set('Cookie', cookie).send({ editedPhotoIds: [id] });

  await g.unlock('2468').expect(204);
  await g.join('Cliente').expect(201);
  await g.pick(a.photoIds[0]!).expect(204);
  await g.submit().expect(200);
  await request(t.http()).patch(review).set('Cookie', cookie).send({ enabled: true }).expect(204);
  await request(t.http()).post(`${studio}/start-editing`).set('Cookie', cookie).expect(200);

  const initial = await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng(320, 200));
  const firstId = ((await initial.req().expect(201)).body as { id: string }).id;
  const getPhoto = async () => ((await g.view().expect(200)).body as PublicAlbum).photos[0];
  expect(await getPhoto()).toMatchObject({ edited: null });
  expect((await getPhoto())?.proofReview).toBeUndefined();
  await decide(firstId).send({ state: 'APPROVED' }).expect(404);
  await deliver().expect(409);

  const other = await registerStudio(t);
  await request(t.http()).post(`${review}/send`).set('Cookie', other.cookie).send({ editedPhotoIds: [firstId] }).expect(404);
  await send(firstId).expect(204);
  const anon = guest(t, a.publicToken, '203.0.113.11');
  const anonDecision = () => anon.agent.put(`/api/public/a/${a.publicToken}/proof-review/${firstId}`).send({ state: 'APPROVED' });
  await anonDecision().expect(401);
  await anon.unlock('2468').expect(204);
  expect((await anonDecision().expect(401)).body).toMatchObject({ needsName: true });
  expect(await getPhoto()).toMatchObject({ edited: null, proofReview: { editedPhotoId: firstId, state: 'PENDING' } });
  await g.download('size=edited').expect(409);
  await g.downloadPhoto(firstId).expect(404);
  await deliver().expect(409);

  await decide(firstId).send({ state: 'CHANGES_REQUESTED', note: 'Tăng sáng' }).expect(204);
  await decide(firstId).send({ state: 'CHANGES_REQUESTED', note: 'Tăng sáng' }).expect(204);
  expect((await getPhoto())?.proofReview).toMatchObject({ state: 'CHANGES_REQUESTED', note: 'Tăng sáng' });
  await send(firstId).expect(409);
  await deliver().expect(409);

  const revisedBytes = await plainPng(640, 400);
  const revised = await uploadEdited(t, cookie, a.id, 'IMG_0001.png', revisedBytes);
  const secondId = ((await revised.req().expect(201)).body as { id: string }).id;
  expect(secondId).not.toBe(firstId);
  expect((await getPhoto())?.proofReview).toBeUndefined();
  await decide(firstId).send({ state: 'APPROVED' }).expect(404);
  await deliver().expect(409);
  await send(secondId).expect(204);
  await decide(secondId).send({ state: 'APPROVED' }).expect(204);
  await send(secondId).expect(204);
  expect((await getPhoto())?.proofReview).toMatchObject({ state: 'APPROVED', editedPhotoId: secondId });
  const late = await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng(800, 500));
  await deliver().expect(200);
  await late.req().expect(409);

  expect(await getPhoto()).toMatchObject({ edited: { fileName: 'IMG_0001.png' } });
  expect((await getPhoto())?.proofReview).toBeUndefined();
  const download = await g.downloadPhoto(a.photoIds[0]!).expect(302);
  const file = await fetch(String(download.headers.location));
  expect(file.status).toBe(200);
  expect(Buffer.from(await file.arrayBuffer())).toEqual(revisedBytes);
  await g.download('size=edited').expect(200);
});

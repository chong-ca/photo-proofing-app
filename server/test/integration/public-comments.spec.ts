import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Comment, PublicAlbum } from '@trap-anh/shared';
import { createSentAlbum, createTestApp, guest, registerStudio, type SentAlbum, type TestApp } from '../app.js';

let t: TestApp;
let cookie: string;
let userId: string;
let a: SentAlbum;
let photo: string;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  ({ cookie, userId } = await registerStudio(t, { studioName: 'Studio Góp Ý' }));
  a = await createSentAlbum(t, cookie);
  photo = a.photoIds[0] ?? '';
});

const stroke = [
  { x: 0, y: 0 },
  { x: 0.5, y: 0.5 },
  { x: 1, y: 1 },
];

describe('góp ý trên ảnh', () => {
  it('góp ý chữ + tag: 201, trả tác giả và mine=true; người khác thấy mine=false', async () => {
    const bride = guest(t, a.publicToken, '1.1.1.1');
    await bride.join('Cô dâu').expect(201);
    const res = await bride.comment(photo, { body: '  Làm mịn da giúp em  ', tags: ['Làm mịn da'] }).expect(201);
    expect(res.body).toMatchObject({
      photoId: photo,
      author: { kind: 'chooser', name: 'Cô dâu' },
      body: 'Làm mịn da giúp em',
      tags: ['Làm mịn da'],
      drawing: null,
      mine: true,
    });

    const list = (await guest(t, a.publicToken, '1.1.1.2').comments(photo).expect(200)).body as Comment[];
    expect(list).toHaveLength(1);
    expect(list[0]?.mine).toBe(false);
  });

  it('chỉ vẽ (không chữ) và chỉ tag đều hợp lệ; commentCount cập nhật trong view', async () => {
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    const drawn = await g.comment(photo, { drawing: [stroke] }).expect(201);
    expect((drawn.body as Comment).drawing).toEqual([stroke]);
    expect((drawn.body as Comment).body).toBeNull();
    await g.comment(photo, { tags: ['Xoá phông'] }).expect(201);
    const view = (await g.view()).body as PublicAlbum;
    expect(view.photos.find((p) => p.id === photo)?.commentCount).toBe(2);
  });

  it('góp ý của studio hiện với author kind studio', async () => {
    await t.prisma.comment.create({ data: { photoId: photo, userId, body: 'Studio đã nhận' } });
    const list = (await guest(t, a.publicToken).comments(photo).expect(200)).body as Comment[];
    expect(list[0]).toMatchObject({ author: { kind: 'studio', name: 'Studio Góp Ý' }, mine: false });
  });

  it.each([
    ['rỗng hoàn toàn', {}],
    ['chỉ khoảng trắng', { body: '   ' }],
    ['quá 1000 ký tự', { body: 'a'.repeat(1001) }],
    ['toạ độ ngoài 0..1', { drawing: [[{ x: 1.2, y: 0.5 }]] }],
    ['nét vẽ rỗng', { drawing: [[]] }],
    ['quá 10 tag', { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }],
    ['quá 50 nét', { drawing: Array.from({ length: 51 }, () => stroke) }],
  ])('góp ý %s trả 400', async (_, body) => {
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.comment(photo, body).expect(400);
  });

  it('đúng 1000 ký tự được nhận', async () => {
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.comment(photo, { body: 'a'.repeat(1000) }).expect(201);
  });

  it('chưa khai tên thì không góp ý được (401); vẫn đọc được danh sách', async () => {
    const g = guest(t, a.publicToken);
    await g.comment(photo, { body: 'x' }).expect(401);
    await g.comments(photo).expect(200);
  });

  it('ảnh album khác trả 404 khi đọc và khi viết', async () => {
    const b = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.comments(b.photoIds[0] ?? '').expect(404);
    await g.comment(b.photoIds[0] ?? '', { body: 'x' }).expect(404);
  });

  it('xoá góp ý của mình 204; của người khác 403; của studio 403; không tồn tại 404', async () => {
    const me = guest(t, a.publicToken, '1.1.1.1');
    const other = guest(t, a.publicToken, '1.1.1.2');
    await me.join('A').expect(201);
    await other.join('B').expect(201);
    const mine = (await me.comment(photo, { body: 'của tôi' }).expect(201)).body as Comment;
    const theirs = (await other.comment(photo, { body: 'của B' }).expect(201)).body as Comment;
    const studio = await t.prisma.comment.create({ data: { photoId: photo, userId, body: 's' } });

    await me.deleteComment(theirs.id).expect(403);
    await me.deleteComment(studio.id).expect(403);
    await me.deleteComment(mine.id).expect(204);
    await me.deleteComment(mine.id).expect(404);
    expect(await t.prisma.comment.count()).toBe(2);
  });

  it('không xoá được góp ý thuộc album khác qua link album này (404)', async () => {
    const b = await createSentAlbum(t, cookie);
    const gb = guest(t, b.publicToken);
    await gb.join('X').expect(201);
    const c = (await gb.comment(b.photoIds[0] ?? '', { body: 'b' }).expect(201)).body as Comment;
    const ga = guest(t, a.publicToken);
    await ga.join('Y').expect(201);
    await ga.deleteComment(c.id).expect(404);
  });

  it('album đã chốt: không góp ý/xoá được (423) nhưng vẫn đọc được', async () => {
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    const c = (await g.comment(photo, { body: 'trước khi chốt' }).expect(201)).body as Comment;
    await g.pick(photo).expect(204);
    await g.submit().expect(200);
    await g.comment(photo, { body: 'sau khi chốt' }).expect(423);
    await g.deleteComment(c.id).expect(423);
    expect(((await g.comments(photo).expect(200)).body as Comment[])).toHaveLength(1);
  });
});

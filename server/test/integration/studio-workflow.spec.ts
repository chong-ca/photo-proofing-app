import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { DEFAULT_TAG_PRESETS } from '@trap-anh/shared';
import type { AlbumCover, AlbumDetail, AlbumSummary, Comment, PublicAlbum, StudioComment, StudioSettings, TagPresets } from '@trap-anh/shared';
import { editedPrefix } from '../../src/storage/storage-keys.js';
import {
  createSentAlbum,
  createTestApp,
  guest,
  plainPng,
  registerStudio,
  uploadEdited,
  type SentAlbum,
  type TestApp,
} from '../app.js';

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
  ({ cookie } = await registerStudio(t, { studioName: 'Studio M5' }));
});

const studio = () => ({
  get: (path: string) => request(t.http()).get(`/api${path}`).set('Cookie', cookie),
  post: (path: string, body?: object) => request(t.http()).post(`/api${path}`).set('Cookie', cookie).send(body),
  patch: (path: string, body: object) => request(t.http()).patch(`/api${path}`).set('Cookie', cookie).send(body),
  put: (path: string, body: object) => request(t.http()).put(`/api${path}`).set('Cookie', cookie).send(body),
  delete: (path: string) => request(t.http()).delete(`/api${path}`).set('Cookie', cookie),
});
const detail = async (id: string) => (await studio().get(`/albums/${id}`).expect(200)).body as AlbumDetail;

/** Album đã chốt: khách "Cô dâu" chọn ảnh 1, 2 và góp ý ảnh 1. */
async function submittedAlbum(photoCount = 3): Promise<SentAlbum> {
  const a = await createSentAlbum(t, cookie, { photoCount });
  const g = guest(t, a.publicToken);
  await g.join('Cô dâu').expect(201);
  await g.pick(a.photoIds[0] ?? '').expect(204);
  await g.pick(a.photoIds[1] ?? '').expect(204);
  await g.comment(a.photoIds[0] ?? '', { body: 'Làm sáng da' }).expect(201);
  await g.submit().expect(200);
  return a;
}

describe('chi tiết album cho studio', () => {
  it('thấy ai chọn ảnh nào, số góp ý, danh sách người chọn và số liệu tổng', async () => {
    const a = await submittedAlbum();
    const d = await detail(a.id);
    expect(d).toMatchObject({ status: 'SUBMITTED', photoCount: 3, pickedCount: 2, editedCount: 0 });
    expect(d.submittedAt).not.toBeNull();
    expect(d.choosers.map((c) => c.displayName)).toEqual(['Cô dâu']);
    const brideId = d.choosers[0]?.id;
    expect(d.photos.map((p) => [p.fileName, p.pickedBy, p.commentCount, p.edited])).toEqual([
      ['IMG_0001.png', [brideId], 1, null],
      ['IMG_0002.png', [brideId], 0, null],
      ['IMG_0003.png', [], 0, null],
    ]);
  });

  it('danh sách album có số ảnh, số đã chọn, và ảnh bìa mặc định là ảnh gốc đầu tiên', async () => {
    const a = await submittedAlbum();
    await studio().post('/albums', { code: 'EMPTY', title: 'Trống' }).expect(201);
    const list = (await studio().get('/albums').expect(200)).body as AlbumSummary[];
    const sent = list.find((x) => x.id === a.id);
    expect(sent).toMatchObject({ photoCount: 3, pickedCount: 2, editedCount: 0, coverPhotoId: null });
    expect(sent?.coverUrl).toContain(a.photoIds[0]);
    expect(list.find((x) => x.code === 'EMPTY')).toMatchObject({ photoCount: 0, pickedCount: 0, coverUrl: null });
  });
});

describe('ảnh bìa', () => {
  it('lưu vị trí ảnh bìa cho Studio và link khách, ảnh mới trở về giữa', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    const path = `/albums/${a.id}/cover`;
    const coverPosition = { x: 29.5, y: 15 };
    await studio().patch(path, { coverPhotoId: a.photoIds[0], coverPosition: { x: -1, y: 50 } }).expect(400);
    const saved = (await studio().patch(path, { coverPhotoId: a.photoIds[0], coverPosition }).expect(200)).body as AlbumCover;
    expect(saved.coverPosition).toEqual(coverPosition);
    expect((await detail(a.id)).coverPosition).toEqual(coverPosition);
    expect(((await g.view().expect(200)).body as PublicAlbum).coverPosition).toEqual(coverPosition);

    await studio().patch(path, { coverPhotoId: a.photoIds[1] }).expect(200);
    expect(((await g.view().expect(200)).body as PublicAlbum).coverPosition).toEqual({ x: 50, y: 50 });
  });

  it('dùng ảnh gốc trên Studio và trang khách, kể cả khi album từng có bìa tải riêng', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    const route = `/albums/${a.id}/cover`;
    await t.prisma.album.update({ where: { id: a.id }, data: { coverKey: `albums/${a.id}/covers/legacy.webp` } });
    await request(t.http()).post(`/api${route}`).set('Cookie', cookie).expect(404);
    const view = (await g.view().expect(200)).body as PublicAlbum;
    expect(view.coverUrl).toContain(a.photoIds[0]);
    expect(view.photos.map((photo) => photo.id)).toEqual(a.photoIds);
    expect((await detail(a.id)).coverUrl).toEqual(view.coverUrl);

    const selected = (await studio().patch(route, { coverPhotoId: a.photoIds[1] }).expect(200)).body as AlbumCover;
    expect(selected.coverPhotoId).toEqual(a.photoIds[1]);
    expect(selected.coverUrl).toContain(a.photoIds[1]);
    expect(((await g.view().expect(200)).body as PublicAlbum).coverUrl).toEqual(selected.coverUrl);
  });

  it('chọn ảnh bìa, bỏ chọn thì về ảnh đầu tiên', async () => {
    const a = await createSentAlbum(t, cookie);
    const g = guest(t, a.publicToken);
    expect(((await g.view().expect(200)).body as PublicAlbum).coverUrl).toContain(a.photoIds[0]);
    const set = (await studio().patch(`/albums/${a.id}`, { coverPhotoId: a.photoIds[2] }).expect(200)).body as AlbumDetail;
    expect(set.coverPhotoId).toBe(a.photoIds[2]);
    expect(set.coverUrl).toContain(a.photoIds[2]);
    expect(((await g.view().expect(200)).body as PublicAlbum).coverUrl).toContain(a.photoIds[2]);
    const cleared = (await studio().patch(`/albums/${a.id}`, { coverPhotoId: null }).expect(200)).body as AlbumDetail;
    expect(cleared.coverPhotoId).toBeNull();
    expect(cleared.coverUrl).toContain(a.photoIds[0]);
    expect(((await g.view().expect(200)).body as PublicAlbum).coverUrl).toContain(a.photoIds[0]);
  });

  it('ảnh của album khác hoặc bản chỉnh sửa không làm ảnh bìa được (404)', async () => {
    const a = await createSentAlbum(t, cookie);
    const b = await createSentAlbum(t, cookie);
    await studio().patch(`/albums/${a.id}`, { coverPhotoId: b.photoIds[0] }).expect(404);
    await studio().patch(`/albums/${a.id}/cover`, { coverPhotoId: b.photoIds[0] }).expect(404);
    const edited = (await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng())).req().expect(201)).body as { id: string };
    await studio().patch(`/albums/${a.id}`, { coverPhotoId: edited.id }).expect(404);
    await studio().patch(`/albums/${a.id}/cover`, { coverPhotoId: edited.id }).expect(404);
  });

  it('xoá ảnh đang làm bìa thì bìa về mặc định', async () => {
    const a = await createSentAlbum(t, cookie);
    await studio().patch(`/albums/${a.id}`, { coverPhotoId: a.photoIds[0] }).expect(200);
    await studio().delete(`/albums/${a.id}/photos/${a.photoIds[0]}`).expect(204);
    const d = await detail(a.id);
    expect(d.coverPhotoId).toBeNull();
    expect(d.coverUrl).toContain(a.photoIds[1]);
  });
});

describe('upload bản chỉnh sửa', () => {
  it('ghép với ảnh gốc cùng tên, không phân biệt hoa thường và đuôi file', async () => {
    const a = await createSentAlbum(t, cookie);
    const res = await (await uploadEdited(t, cookie, a.id, 'img_0002.PNG', await plainPng(500, 300))).req().expect(201);
    expect(res.body).toMatchObject({ kind: 'EDITED', fileName: 'img_0002.PNG', folderId: a.folderId });
    const d = await detail(a.id);
    expect(d.photos).toHaveLength(3);
    expect(d.editedCount).toBe(1);
    expect(d.photos[1]?.edited).toMatchObject({ fileName: 'img_0002.PNG' });
    expect(d.photos[0]?.edited).toBeNull();
  });

  it('ghép hậu tố edit và final, ưu tiên tên chính xác trước khi bỏ hậu tố', async () => {
    const a = await createSentAlbum(t, cookie);
    const [first, second, third] = a.photoIds;
    const edited = await uploadEdited(t, cookie, a.id, 'img_0001-EDIT.png', await plainPng());
    await edited.req().expect(201);
    await t.prisma.photo.update({ where: { id: third! }, data: { fileName: 'IMG_0002-final.jpg' } });
    const exact = await uploadEdited(t, cookie, a.id, 'img_0002-FINAL.png', await plainPng());
    await exact.req().expect(201);
    const fallback = await uploadEdited(t, cookie, a.id, 'IMG_0002-edit.png', await plainPng());
    await fallback.req().expect(201);

    const album = await detail(a.id);
    expect(album.photos.find((photo) => photo.id === first)?.edited?.fileName).toBe('img_0001-EDIT.png');
    expect(album.photos.find((photo) => photo.id === second)?.edited?.fileName).toBe('IMG_0002-edit.png');
    expect(album.photos.find((photo) => photo.id === third)?.edited?.fileName).toBe('img_0002-FINAL.png');
  });

  it('không có ảnh gốc cùng tên: 422 và file vừa upload bị xoá khỏi kho', async () => {
    const a = await createSentAlbum(t, cookie);
    const up = await uploadEdited(t, cookie, a.id, 'IMG_9999.png', await plainPng());
    const res = await up.req().expect(422);
    expect((res.body as { message: string }).message).toContain('IMG_9999');
    expect(await t.storage.headSize(up.key)).toBeNull();
  });

  it('tên chỉ trùng tiền tố (IMG_0001 vs IMG_00011) không bị ghép nhầm', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1 });
    await (await uploadEdited(t, cookie, a.id, 'IMG_00011.png', await plainPng())).req().expect(422);
  });

  it('upload lại bản sửa cho cùng ảnh gốc thì thay bản cũ', async () => {
    const a = await createSentAlbum(t, cookie);
    const first = (await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng())).req().expect(201)).body as {
      id: string;
    };
    const firstKey = (await t.prisma.photo.findUniqueOrThrow({ where: { id: first.id } })).storageKey;
    const second = (await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng(400, 400))).req().expect(201)).body as {
      id: string;
    };
    expect(second.id).not.toBe(first.id);
    expect(await t.prisma.photo.count({ where: { albumId: a.id, kind: 'EDITED' } })).toBe(1);
    expect(await t.storage.headSize(firstKey)).toBeNull();
    expect((await detail(a.id)).photos[0]?.edited?.id).toBe(second.id);
  });

  it('gọi finalize lại cùng key (client retry): 200, không xoá chính nó', async () => {
    const a = await createSentAlbum(t, cookie);
    const up = await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng());
    const created = (await up.req().expect(201)).body as { id: string };
    const again = await studio()
      .post(`/albums/${a.id}/photos`, { kind: 'EDITED', key: up.key, fileName: 'IMG_0001.png' })
      .expect(200);
    expect((again.body as { id: string }).id).toBe(created.id);
    expect((await detail(a.id)).editedCount).toBe(1);
  });

  it('hai thư mục có ảnh gốc trùng tên: 409 nếu không chọn thư mục, chọn thì ghép đúng', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1 });
    const folder = (await studio().post(`/albums/${a.id}/folders`, { name: 'Tiệc' }).expect(201)).body as { id: string };
    const other = await createSentAlbum(t, cookie, { photoCount: 1 });
    // Đưa một ảnh cùng tên vào thư mục thứ hai của album a.
    await t.prisma.photo.update({ where: { id: other.photoIds[0] ?? '' }, data: { albumId: a.id, folderId: folder.id } });

    await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng())).req().expect(409);
    const res = await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng(), folder.id)).req().expect(201);
    expect((res.body as { folderId: string }).folderId).toBe(folder.id);
  });

  it('chọn ảnh gốc bằng ID khi tên trùng, kể cả khi hai bản sửa có cùng tên', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 2 });
    const [firstId, secondId] = a.photoIds;
    await t.prisma.photo.update({ where: { id: secondId! }, data: { fileName: 'IMG_0001.jpg' } });
    const ambiguous = await uploadEdited(t, cookie, a.id, 'img_0001.png', await plainPng(), a.folderId);
    const conflict = await ambiguous.req().expect(409);
    expect(conflict.body).toMatchObject({ reason: 'EDITED_MATCH_REQUIRED' });
    const fallback = await uploadEdited(t, cookie, a.id, 'img_0001-final.png', await plainPng());
    expect((await fallback.req().expect(409)).body).toMatchObject({ reason: 'EDITED_MATCH_REQUIRED' });

    const first = await uploadEdited(t, cookie, a.id, 'final.png', await plainPng());
    const second = await uploadEdited(t, cookie, a.id, 'final.png', await plainPng());
    const firstEdit = (await first.req(firstId).expect(201)).body as { id: string };
    const secondEdit = (await second.req(secondId).expect(201)).body as { id: string };
    await second.req(secondId).expect(200);
    await second.req(firstId).expect(409);

    const album = await detail(a.id);
    expect(album.photos.find((p) => p.id === firstId)?.edited).toMatchObject({ id: firstEdit.id, fileName: 'final.png' });
    expect(album.photos.find((p) => p.id === secondId)?.edited).toMatchObject({ id: secondEdit.id, fileName: 'final.png' });

    const other = await createSentAlbum(t, cookie, { photoCount: 1 });
    const wrongAlbum = await uploadEdited(t, cookie, other.id, 'final.png', await plainPng());
    await wrongAlbum.req(firstId).expect(404);
    const wrongKind = await uploadEdited(t, cookie, a.id, 'final.png', await plainPng());
    await wrongKind.req(firstEdit.id).expect(404);
  });

  it('key bản sửa phải nằm trong thư mục edited của đúng album', async () => {
    const a = await createSentAlbum(t, cookie);
    const original = await t.prisma.photo.findUniqueOrThrow({ where: { id: a.photoIds[0] ?? '' } });
    await studio().post(`/albums/${a.id}/photos`, { kind: 'EDITED', key: original.storageKey, fileName: 'IMG_0001.png' }).expect(404);
    await studio()
      .post(`/albums/${a.id}/photos`, { kind: 'ORIGINAL', folderId: a.folderId, key: `${editedPrefix(a.id)}x.png`, fileName: 'x.png' })
      .expect(404);
  });

  it('ảnh gốc thì vẫn bắt chọn thư mục (400)', async () => {
    const a = await createSentAlbum(t, cookie);
    await studio()
      .post(`/albums/${a.id}/uploads`, { files: [{ fileName: 'a.png', contentType: 'image/png', sizeBytes: 10 }] })
      .expect(400);
  });

  it('xoá ảnh gốc thì xoá luôn bản sửa; xoá riêng bản sửa thì ảnh gốc còn', async () => {
    const a = await createSentAlbum(t, cookie);
    const e1 = (await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng())).req().expect(201)).body as { id: string };
    const e2 = (await (await uploadEdited(t, cookie, a.id, 'IMG_0002.png', await plainPng())).req().expect(201)).body as { id: string };
    await studio().delete(`/albums/${a.id}/photos/${a.photoIds[0]}`).expect(204);
    expect(await t.prisma.photo.findUnique({ where: { id: e1.id } })).toBeNull();

    await studio().delete(`/albums/${a.id}/photos/${e2.id}`).expect(204);
    const d = await detail(a.id);
    expect(d.photos.map((p) => [p.fileName, p.edited])).toEqual([
      ['IMG_0002.png', null],
      ['IMG_0003.png', null],
    ]);
  });
});

describe('chuyển trạng thái chỉnh sửa → giao', () => {
  it('SUBMITTED → EDITING → DELIVERED; khách không mở lại chọn được', async () => {
    const a = await submittedAlbum();
    expect(((await studio().post(`/albums/${a.id}/start-editing`).expect(200)).body as AlbumDetail).status).toBe('EDITING');
    await studio().post(`/albums/${a.id}/unlock`).expect(409);
    await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng())).req().expect(201);
    expect(((await studio().post(`/albums/${a.id}/deliver`).expect(200)).body as AlbumDetail).status).toBe('DELIVERED');
    const view = (await guest(t, a.publicToken).view().expect(200)).body as PublicAlbum;
    expect(view).toMatchObject({ status: 'DELIVERED', selectionOpen: false, closedReason: 'finished' });
  });

  it.each(['DRAFT', 'SENT', 'SELECTING', 'EDITING', 'DELIVERED'] as const)('bắt đầu chỉnh sửa khi %s: 409', async (status) => {
    const a = await createSentAlbum(t, cookie);
    await t.prisma.album.update({ where: { id: a.id }, data: { status } });
    await studio().post(`/albums/${a.id}/start-editing`).expect(409);
  });

  it('giao khi chưa ở EDITING: 409; EDITING mà chưa có bản sửa: 422', async () => {
    const a = await submittedAlbum();
    await studio().post(`/albums/${a.id}/deliver`).expect(409);
    await studio().post(`/albums/${a.id}/start-editing`).expect(200);
    await studio().post(`/albums/${a.id}/deliver`).expect(422);
  });

  it('album studio khác: 404', async () => {
    const a = await submittedAlbum();
    const other = await registerStudio(t);
    await request(t.http()).post(`/api/albums/${a.id}/start-editing`).set('Cookie', other.cookie).expect(404);
    await request(t.http()).post(`/api/albums/${a.id}/deliver`).set('Cookie', other.cookie).expect(404);
  });
});

describe('khách và bản chỉnh sửa', () => {
  async function deliveredAlbum() {
    const a = await submittedAlbum();
    await studio().post(`/albums/${a.id}/start-editing`).expect(200);
    await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng(640, 480))).req().expect(201);
    return a;
  }

  it('bản sửa không hiện thành ảnh riêng trong album của khách', async () => {
    const a = await deliveredAlbum();
    const view = (await guest(t, a.publicToken).view().expect(200)).body as PublicAlbum;
    expect(view.photos).toHaveLength(3);
    expect(view.photos.every((p) => p.kind === 'ORIGINAL')).toBe(true);
  });

  it('chưa giao thì khách không thấy bản sửa, giao rồi mới thấy', async () => {
    const a = await deliveredAlbum();
    let view = (await guest(t, a.publicToken).view()).body as PublicAlbum;
    expect(view.photos[0]?.edited).toBeNull();
    await studio().post(`/albums/${a.id}/deliver`).expect(200);
    view = (await guest(t, a.publicToken).view()).body as PublicAlbum;
    expect(view.photos[0]?.edited).toMatchObject({ fileName: 'IMG_0001.png' });
    expect(view.photos[1]?.edited).toBeNull();
  });

  it('album còn trạng thái duyệt cũ vẫn giao và thay bản chỉnh được', async () => {
    const a = await deliveredAlbum();
    await t.prisma.album.update({
      where: { id: a.id },
      data: { proofReviewEnabled: true, proofReviewStartedAt: new Date() },
    });
    await t.prisma.photo.updateMany({
      where: { albumId: a.id, kind: 'EDITED' },
      data: { proofReviewState: 'PENDING' },
    });

    const g = guest(t, a.publicToken);
    const before = (await g.view().expect(200)).body as PublicAlbum;
    expect(before.photos[0]?.edited).toBeNull();
    expect(before.photos[0]).not.toHaveProperty('proofReview');
    await studio().post(`/albums/${a.id}/deliver`).expect(200);
    await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng())).req().expect(201);
    const after = (await g.view().expect(200)).body as PublicAlbum;
    expect(after.photos[0]?.edited?.fileName).toBe('IMG_0001.png');
  });

  it('id bản sửa không dùng để chọn hay góp ý được (404)', async () => {
    const a = await createSentAlbum(t, cookie);
    const edited = (await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng())).req().expect(201)).body as { id: string };
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.pick(edited.id).expect(404);
    await g.comment(edited.id, { body: 'x' }).expect(404);
    await g.comments(edited.id).expect(404);
  });

  it('tải zip: bản sửa chỉ khi đã giao (409 trước đó); "tất cả" không lẫn bản sửa', async () => {
    const a = await deliveredAlbum();
    const g = guest(t, a.publicToken);
    await g.download('scope=all&size=edited').expect(409);
    const all = await g.download('scope=all&size=original').expect(200);
    expect((all.body as Buffer).toString('latin1')).not.toMatch(/edited/);
    await studio().post(`/albums/${a.id}/deliver`).expect(200);
    const res = await g.download('scope=all&size=edited').expect(200);
    expect(res.headers['content-disposition']).toContain('-chinh-sua.zip');
    // Chỉ 1 ảnh có bản sửa: zip có đúng một entry tên IMG_0001.png.
    const names = (res.body as Buffer).toString('latin1').match(/IMG_\d{4}\.png/g) ?? [];
    expect(new Set(names)).toEqual(new Set(['IMG_0001.png']));
  });

  it('khách thấy góp ý trả lời của studio, có tên studio (máy khác nên không phải "của tôi")', async () => {
    const a = await submittedAlbum();
    await studio().post(`/albums/${a.id}/photos/${a.photoIds[0]}/comments`, { body: 'Studio đã nhận' }).expect(201);
    const list = (await guest(t, a.publicToken).comments(a.photoIds[0] ?? '').expect(200)).body as Comment[];
    expect(list.map((c) => [c.author.kind, c.author.name, c.mine])).toEqual([
      ['chooser', 'Cô dâu', false],
      ['studio', 'Studio M5', false],
    ]);
  });
});

describe('góp ý phía studio', () => {
  it('đọc toàn bộ góp ý của album, góp ý của studio có mine=true', async () => {
    const a = await submittedAlbum();
    await studio().post(`/albums/${a.id}/photos/${a.photoIds[1]}/comments`, { tags: ['Đã sửa'] }).expect(201);
    const list = (await studio().get(`/albums/${a.id}/comments`).expect(200)).body as Comment[];
    expect(list.map((c) => [c.photoId, c.author.kind, c.mine])).toEqual([
      [a.photoIds[0], 'chooser', false],
      [a.photoIds[1], 'studio', true],
    ]);
  });

  it('studio đánh dấu góp ý đã xử lý và mở lại; khách không thấy trạng thái nội bộ', async () => {
    const album = await submittedAlbum();
    const photoId = album.photoIds[0]!;
    const comments = async () =>
      (await studio().get(`/albums/${album.id}/comments`).expect(200)).body as StudioComment[];
    const [comment] = await comments();
    expect(comment?.resolved).toBe(false);

    const path = `/albums/${album.id}/comments/${comment?.id}/resolution`;
    const other = await registerStudio(t);
    await request(t.http()).patch(`/api${path}`).set('Cookie', other.cookie).send({ resolved: true }).expect(404);
    await studio().patch(path, { resolved: 'true' }).expect(400);
    await studio().patch(path, { resolved: true }).expect(204);
    await studio().patch(path, { resolved: true }).expect(204);
    expect((await comments())[0]?.resolved).toBe(true);
    const publicComments = (await guest(t, album.publicToken).comments(photoId).expect(200)).body as Comment[];
    expect(publicComments[0]).not.toHaveProperty('resolved');

    await studio().patch(path, { resolved: false }).expect(204);
    expect((await comments())[0]?.resolved).toBe(false);
  });

  it('studio trả lời được cả khi album đã khoá; góp ý rỗng 400; ảnh album khác 404', async () => {
    const a = await submittedAlbum();
    const b = await createSentAlbum(t, cookie);
    await studio().post(`/albums/${a.id}/photos/${a.photoIds[2]}/comments`, { body: 'ok' }).expect(201);
    await studio().post(`/albums/${a.id}/photos/${a.photoIds[2]}/comments`, { body: '  ' }).expect(400);
    await studio().post(`/albums/${a.id}/photos/${b.photoIds[0]}/comments`, { body: 'x' }).expect(404);
  });

  it('xoá góp ý của studio 204; của khách 403; studio khác 404', async () => {
    const a = await submittedAlbum();
    const mine = (await studio().post(`/albums/${a.id}/photos/${a.photoIds[0]}/comments`, { body: 'x' }).expect(201)).body as Comment;
    const list = (await studio().get(`/albums/${a.id}/comments`).expect(200)).body as Comment[];
    const guestComment = list.find((c) => c.author.kind === 'chooser');
    await studio().delete(`/albums/${a.id}/comments/${guestComment?.id}`).expect(403);
    const other = await registerStudio(t);
    await request(t.http()).delete(`/api/albums/${a.id}/comments/${mine.id}`).set('Cookie', other.cookie).expect(404);
    await request(t.http()).get(`/api/albums/${a.id}/comments`).set('Cookie', other.cookie).expect(404);
    await studio().delete(`/albums/${a.id}/comments/${mine.id}`).expect(204);
  });

  it('khách không xoá được góp ý của studio (403)', async () => {
    const a = await createSentAlbum(t, cookie);
    const c = (await studio().post(`/albums/${a.id}/photos/${a.photoIds[0]}/comments`, { body: 'x' }).expect(201)).body as Comment;
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.deleteComment(c.id).expect(403);
  });
});

describe('cài đặt studio', () => {
  it('đổi tên và SĐT; khách thấy SĐT, phiên đăng nhập thấy tên mới', async () => {
    const a = await createSentAlbum(t, cookie);
    const res = await studio().patch('/studio', { name: 'Studio Mới', phone: '0901 234 567' }).expect(200);
    const empty = { address: null, website: null, email: null, primaryColor: null, logoUrl: null };
    expect(res.body as StudioSettings).toEqual({ name: 'Studio Mới', phone: '0901 234 567', ...empty });
    expect(((await studio().get('/auth/me').expect(200)).body as { studio: { name: string } }).studio.name).toBe('Studio Mới');
    const view = (await guest(t, a.publicToken).view()).body as PublicAlbum;
    expect(view.studio).toEqual({ name: 'Studio Mới', phone: '0901 234 567', ...empty });
  });

  it('xoá SĐT bằng chuỗi rỗng; SĐT sai 400; body rỗng 400; chưa đăng nhập 401', async () => {
    await studio().patch('/studio', { phone: '0901234567' }).expect(200);
    expect((await studio().patch('/studio', { phone: '' }).expect(200)).body).toMatchObject({ phone: null });
    await studio().patch('/studio', { phone: 'gọi tôi' }).expect(400);
    await studio().patch('/studio', {}).expect(400);
    await request(t.http()).get('/api/studio').expect(401);
  });
});

describe('cài đặt studio: liên hệ và màu chủ đạo', () => {
  it('lưu địa chỉ, website, email, màu; khách thấy đủ', async () => {
    const a = await createSentAlbum(t, cookie);
    const res = await studio()
      .patch('/studio', { address: '12 Lê Lợi, Q1', website: 'studio.vn', email: 'lienhe@studio.vn', primaryColor: '#E11D48' })
      .expect(200);
    const expected = { address: '12 Lê Lợi, Q1', website: 'https://studio.vn', email: 'lienhe@studio.vn', primaryColor: '#e11d48' };
    expect(res.body as StudioSettings).toMatchObject(expected);
    expect((await studio().get('/studio').expect(200)).body as StudioSettings).toMatchObject(expected);
    expect(((await guest(t, a.publicToken).view()).body as PublicAlbum).studio).toMatchObject(expected);
  });

  it('chuỗi rỗng xoá từng field, field khác giữ nguyên', async () => {
    await studio().patch('/studio', { address: 'A', website: 'https://a.vn', email: 'a@a.vn', primaryColor: '#112233' }).expect(200);
    const res = await studio().patch('/studio', { website: '', primaryColor: '' }).expect(200);
    expect(res.body as StudioSettings).toMatchObject({ address: 'A', website: null, email: 'a@a.vn', primaryColor: null });
  });

  it('website, email, màu sai thì 400 và không lưu gì', async () => {
    await studio().patch('/studio', { address: 'Cũ' }).expect(200);
    await studio().patch('/studio', { address: 'Mới', website: 'javascript:alert(1)' }).expect(400);
    await studio().patch('/studio', { email: 'khong-phai-email' }).expect(400);
    await studio().patch('/studio', { primaryColor: 'red' }).expect(400);
    expect((await studio().get('/studio').expect(200)).body as StudioSettings).toMatchObject({ address: 'Cũ', website: null });
  });

  it('cài đặt của studio này không lẫn sang studio khác', async () => {
    const other = await registerStudio(t);
    await studio().patch('/studio', { primaryColor: '#112233' }).expect(200);
    const res = await request(t.http()).get('/api/studio').set('Cookie', other.cookie).expect(200);
    expect(res.body as StudioSettings).toMatchObject({ primaryColor: null });
  });
});

describe('logo studio', () => {
  async function uploadLogo(bytes: Buffer, contentType = 'image/png', c = cookie): Promise<string> {
    const presign = await request(t.http())
      .post('/api/studio/logo/upload')
      .set('Cookie', c)
      .send({ contentType, sizeBytes: bytes.length })
      .expect(200);
    const { key, url } = presign.body as { key: string; url: string };
    const put = await fetch(url, { method: 'PUT', headers: { 'Content-Type': contentType }, body: new Uint8Array(bytes) });
    if (!put.ok) throw new Error(`PUT lên S3 lỗi ${put.status}`);
    return key;
  }

  it('upload logo: studio và khách thấy logoUrl; đổi logo thì file cũ bị xoá', async () => {
    const a = await createSentAlbum(t, cookie);
    const first = await uploadLogo(await plainPng(120, 40));
    const res = await studio().put('/studio/logo', { key: first }).expect(200);
    expect((res.body as StudioSettings).logoUrl).toContain(encodeURI(first).split('/').pop());
    expect(((await guest(t, a.publicToken).view()).body as PublicAlbum).studio.logoUrl).not.toBeNull();

    const second = await uploadLogo(await plainPng(80, 80));
    await studio().put('/studio/logo', { key: second }).expect(200);
    expect(await t.storage.headSize(first)).toBeNull();
    expect(await t.storage.headSize(second)).not.toBeNull();
  });

  it('gửi lại cùng key (retry) trả 200 và không xoá chính nó', async () => {
    const key = await uploadLogo(await plainPng());
    await studio().put('/studio/logo', { key }).expect(200);
    await studio().put('/studio/logo', { key }).expect(200);
    expect(await t.storage.headSize(key)).not.toBeNull();
  });

  it('xoá logo: logoUrl null và file bị xoá', async () => {
    const key = await uploadLogo(await plainPng());
    await studio().put('/studio/logo', { key }).expect(200);
    const res = await studio().delete('/studio/logo').expect(200);
    expect((res.body as StudioSettings).logoUrl).toBeNull();
    expect(await t.storage.headSize(key)).toBeNull();
  });

  it('presign: quá 2MB hoặc sai định dạng thì 400', async () => {
    await studio().post('/studio/logo/upload', { contentType: 'image/png', sizeBytes: 2 * 1024 * 1024 + 1 }).expect(400);
    await studio().post('/studio/logo/upload', { contentType: 'image/svg+xml', sizeBytes: 100 }).expect(400);
  });

  it('URL upload logo khoá đúng dung lượng đã khai', async () => {
    const presign = await studio().post('/studio/logo/upload', { contentType: 'image/png', sizeBytes: 100 }).expect(200);
    const url = new URL((presign.body as { url: string }).url);
    expect(url.searchParams.get('X-Amz-SignedHeaders')?.split(';')).toContain('content-length');
  });

  it('chưa upload file thì 422', async () => {
    const presign = await studio().post('/studio/logo/upload', { contentType: 'image/png', sizeBytes: 100 }).expect(200);
    await studio().put('/studio/logo', { key: (presign.body as { key: string }).key }).expect(422);
  });

  it('file không phải ảnh thì 422 và bị xoá khỏi kho', async () => {
    const key = await uploadLogo(Buffer.from('khong phai anh'), 'image/png');
    await studio().put('/studio/logo', { key }).expect(422);
    expect(await t.storage.headSize(key)).toBeNull();
    expect((await studio().get('/studio').expect(200)).body as StudioSettings).toMatchObject({ logoUrl: null });
  });

  it('file thật lớn hơn 2MB (khai sai lúc presign) thì 422 và bị xoá', async () => {
    const presign = await studio().post('/studio/logo/upload', { contentType: 'image/png', sizeBytes: 100 }).expect(200);
    const { key } = presign.body as { key: string };
    await t.storage.put(key, Buffer.alloc(2 * 1024 * 1024 + 1), 'image/png');
    await studio().put('/studio/logo', { key }).expect(422);
    expect(await t.storage.headSize(key)).toBeNull();
  });

  it('key của studio khác hoặc ngoài thư mục logo thì 422', async () => {
    const other = await registerStudio(t);
    const otherKey = await uploadLogo(await plainPng(), 'image/png', other.cookie);
    await studio().put('/studio/logo', { key: otherKey }).expect(422);
    const a = await createSentAlbum(t, cookie);
    await studio().put('/studio/logo', { key: `albums/${a.id}/originals/IMG_0001.png` }).expect(422);
    expect(await t.storage.headSize(otherKey)).not.toBeNull();
  });
});

describe('tag góp ý nhanh', () => {
  it('studio mới có tag mặc định, khách thấy đúng thứ tự và có thể xoá hết tag', async () => {
    const a = await createSentAlbum(t, cookie);
    expect(((await studio().get('/studio/tag-presets').expect(200)).body as TagPresets).labels).toEqual(DEFAULT_TAG_PRESETS);
    expect(((await guest(t, a.publicToken).view()).body as PublicAlbum).tagPresets).toEqual(DEFAULT_TAG_PRESETS);
    await studio().put('/studio/tag-presets', { labels: [] }).expect(200);
    expect(((await guest(t, a.publicToken).view()).body as PublicAlbum).tagPresets).toEqual([]);
  });

  it('lưu theo thứ tự, thay cả danh sách; khách thấy đúng thứ tự', async () => {
    const a = await createSentAlbum(t, cookie);
    await studio().put('/studio/tag-presets', { labels: ['Làm mịn da', 'Xoá phông', 'Chỉnh sáng'] }).expect(200);
    const res = await studio().put('/studio/tag-presets', { labels: ['Chỉnh sáng', 'Làm mịn da'] }).expect(200);
    expect(res.body as TagPresets).toEqual({ labels: ['Chỉnh sáng', 'Làm mịn da'] });
    expect(((await studio().get('/studio/tag-presets').expect(200)).body as TagPresets).labels).toEqual(['Chỉnh sáng', 'Làm mịn da']);
    expect(((await guest(t, a.publicToken).view()).body as PublicAlbum).tagPresets).toEqual(['Chỉnh sáng', 'Làm mịn da']);
  });

  it('tag trùng 400 và không làm mất danh sách cũ; danh sách rỗng xoá hết', async () => {
    await studio().put('/studio/tag-presets', { labels: ['A'] }).expect(200);
    await studio().put('/studio/tag-presets', { labels: ['B', 'b'] }).expect(400);
    expect(((await studio().get('/studio/tag-presets')).body as TagPresets).labels).toEqual(['A']);
    await studio().put('/studio/tag-presets', { labels: [] }).expect(200);
    expect(((await studio().get('/studio/tag-presets')).body as TagPresets).labels).toEqual([]);
  });

  it('tag của studio này không lẫn sang studio khác', async () => {
    await studio().put('/studio/tag-presets', { labels: ['Riêng'] }).expect(200);
    const other = await registerStudio(t);
    const res = await request(t.http()).get('/api/studio/tag-presets').set('Cookie', other.cookie).expect(200);
    expect((res.body as TagPresets).labels).toEqual(DEFAULT_TAG_PRESETS);
  });
});

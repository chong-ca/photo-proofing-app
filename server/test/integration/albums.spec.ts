import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { AlbumDetail, AlbumSummary, AlbumTemplate, NextAlbumCode } from '@trap-anh/shared';
import { ALBUM_PACKAGE_PALETTE, albumCodePrefix, defaultStorageExpiry } from '@trap-anh/shared';
import { createTestApp, registerStudio, type TestApp } from '../app.js';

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

const DAY = 86_400_000;
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

async function createAlbum(c: string, body: Record<string, unknown> = {}): Promise<AlbumDetail> {
  const res = await request(t.http())
    .post('/api/albums')
    .set('Cookie', c)
    .send({ code: `DH-${Math.random().toString(36).slice(2, 8)}`, title: 'Album test', ...body })
    .expect(201);
  return res.body as AlbumDetail;
}

describe('tạo album', () => {
  it('tạo kèm thư mục mặc định, không trả PIN hash, token đủ dài', async () => {
    const album = await createAlbum(cookie, {
      code: 'DH CD TRANG',
      title: 'Lễ đính hôn Trang & Tín',
      quota: 60,
      selectionDeadline: iso(14 * DAY),
      storageExpiresAt: iso(180 * DAY),
      pin: '2468',
    });
    expect(album).toMatchObject({
      code: 'DH CD TRANG',
      title: 'Lễ đính hôn Trang & Tín',
      status: 'DRAFT',
      quota: 60,
      hasPin: true,
      allowDownload: true,
      photoCount: 0,
      coverUrl: null,
    });
    expect(album.folders.map((f) => f.name)).toEqual(['Ảnh']);
    expect(JSON.stringify(album)).not.toMatch(/pinHash|argon2/);
    expect(album.publicToken.length).toBeGreaterThanOrEqual(32);
  });

  it('mặc định không quota, không hạn chọn, không PIN; hạn lưu trữ = hết ngày tạo (giờ VN) + 6 tháng', async () => {
    const album = await createAlbum(cookie);
    expect(album).toMatchObject({ quota: null, selectionDeadline: null, hasPin: false, pin: null, lockedAt: null });
    expect(album.storageExpiresAt).toBe(defaultStorageExpiry(new Date(album.createdAt)).toISOString());
  });

  it('gửi hạn lưu trữ null thì album không hết hạn', async () => {
    const album = await createAlbum(cookie, { storageExpiresAt: null });
    expect(album.storageExpiresAt).toBeNull();
  });

  it('hạn chọn sau hạn lưu trữ mặc định (6 tháng) thì 400, không tạo album', async () => {
    await request(t.http())
      .post('/api/albums')
      .set('Cookie', cookie)
      .send({ code: 'XA', title: 'x', selectionDeadline: iso(400 * DAY) })
      .expect(400);
    expect(await t.prisma.album.count()).toBe(0);
  });

  it('mã album trùng trong studio trả 409', async () => {
    await createAlbum(cookie, { code: 'DH-01' });
    await request(t.http()).post('/api/albums').set('Cookie', cookie).send({ code: 'DH-01', title: 'x' }).expect(409);
  });

  it('studio khác dùng cùng mã album được', async () => {
    const other = await registerStudio(t);
    await createAlbum(cookie, { code: 'DH-01' });
    await createAlbum(other.cookie, { code: 'DH-01' });
  });

  it.each([
    ['quota 0', { quota: 0 }],
    ['quota âm', { quota: -5 }],
    ['quota số thập phân', { quota: 1.5 }],
    ['PIN 3 số', { pin: '123' }],
    ['PIN có chữ', { pin: '12a4' }],
    ['hạn lưu trữ trước hạn chọn', { selectionDeadline: iso(10 * DAY), storageExpiresAt: iso(5 * DAY) }],
    ['hạn lưu trữ bằng hạn chọn', { selectionDeadline: iso(10 * DAY), storageExpiresAt: iso(10 * DAY) }],
    ['ngày không có múi giờ', { selectionDeadline: '2026-12-31T10:00:00' }],
    ['thiếu title', { title: '' }],
  ])('%s trả 400', async (_, body) => {
    await request(t.http())
      .post('/api/albums')
      .set('Cookie', cookie)
      .send({ code: 'X', title: 'x', ...body })
      .expect(400);
    expect(await t.prisma.album.count()).toBe(0);
  });

  it('chưa đăng nhập trả 401', async () => {
    await request(t.http()).post('/api/albums').send({ code: 'X', title: 'x' }).expect(401);
  });
});

describe('xem danh sách và chi tiết', () => {
  it('chỉ thấy album của studio mình, mới nhất trước', async () => {
    const other = await registerStudio(t);
    const a1 = await createAlbum(cookie, { code: 'A1' });
    const a2 = await createAlbum(cookie, { code: 'A2' });
    await createAlbum(other.cookie, { code: 'B1' });

    const res = await request(t.http()).get('/api/albums').set('Cookie', cookie).expect(200);
    expect((res.body as AlbumSummary[]).map((a) => a.id)).toEqual([a2.id, a1.id]);
  });

  it('lọc theo trạng thái; trạng thái không hợp lệ trả 400', async () => {
    const a = await createAlbum(cookie);
    await t.prisma.album.update({ where: { id: a.id }, data: { status: 'SELECTING' } });
    await createAlbum(cookie);

    const res = await request(t.http()).get('/api/albums?status=SELECTING').set('Cookie', cookie).expect(200);
    expect((res.body as AlbumSummary[]).map((x) => x.id)).toEqual([a.id]);
    await request(t.http()).get('/api/albums?status=DONE').set('Cookie', cookie).expect(400);
  });

  it('album của studio khác trả 404 cho cả xem, sửa, xoá, thêm thư mục', async () => {
    const other = await registerStudio(t);
    const theirs = await createAlbum(other.cookie);
    await request(t.http()).get(`/api/albums/${theirs.id}`).set('Cookie', cookie).expect(404);
    await request(t.http()).patch(`/api/albums/${theirs.id}`).set('Cookie', cookie).send({ title: 'hack' }).expect(404);
    await request(t.http()).delete(`/api/albums/${theirs.id}`).set('Cookie', cookie).expect(404);
    await request(t.http())
      .post(`/api/albums/${theirs.id}/folders`)
      .set('Cookie', cookie)
      .send({ name: 'x' })
      .expect(404);
    const still = await t.prisma.album.findUniqueOrThrow({ where: { id: theirs.id } });
    expect(still.title).toBe('Album test');
  });

  it('id không phải uuid trả 400; uuid không tồn tại trả 404', async () => {
    await request(t.http()).get('/api/albums/abc').set('Cookie', cookie).expect(400);
    await request(t.http()).get('/api/albums/0196a1b2-0000-7000-8000-000000000000').set('Cookie', cookie).expect(404);
  });
});

describe('sửa album', () => {
  it('sửa một phần, field không gửi thì giữ nguyên', async () => {
    const a = await createAlbum(cookie, { quota: 30, title: 'Cũ' });
    const res = await request(t.http()).patch(`/api/albums/${a.id}`).set('Cookie', cookie).send({ title: 'Mới' }).expect(200);
    expect(res.body).toMatchObject({ title: 'Mới', quota: 30, code: a.code });
  });

  it('null xoá quota; đặt rồi bỏ PIN', async () => {
    const a = await createAlbum(cookie, { quota: 30 });
    await request(t.http()).patch(`/api/albums/${a.id}`).set('Cookie', cookie).send({ quota: null, pin: '1234' }).expect(200);
    let row = await t.prisma.album.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.quota).toBeNull();
    expect(row.pinHash).toMatch(/^\$argon2id\$/);

    const res = await request(t.http()).patch(`/api/albums/${a.id}`).set('Cookie', cookie).send({ pin: null }).expect(200);
    expect((res.body as AlbumDetail).hasPin).toBe(false);
    row = await t.prisma.album.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.pinHash).toBeNull();
  });

  it('chỉ gửi hạn lưu trữ nhưng sớm hơn hạn chọn đang có thì trả 400', async () => {
    const a = await createAlbum(cookie, { selectionDeadline: iso(10 * DAY), storageExpiresAt: iso(100 * DAY) });
    await request(t.http())
      .patch(`/api/albums/${a.id}`)
      .set('Cookie', cookie)
      .send({ storageExpiresAt: iso(5 * DAY) })
      .expect(400);
  });

  it('body rỗng trả 400; đổi sang mã đã có trả 409', async () => {
    const a = await createAlbum(cookie, { code: 'A' });
    await createAlbum(cookie, { code: 'B' });
    await request(t.http()).patch(`/api/albums/${a.id}`).set('Cookie', cookie).send({}).expect(400);
    await request(t.http()).patch(`/api/albums/${a.id}`).set('Cookie', cookie).send({ code: 'B' }).expect(409);
  });

  it('không cho sửa status, publicToken qua PATCH', async () => {
    const a = await createAlbum(cookie);
    await request(t.http())
      .patch(`/api/albums/${a.id}`)
      .set('Cookie', cookie)
      .send({ title: 'x', status: 'DELIVERED', publicToken: 'abc' })
      .expect(200);
    const row = await t.prisma.album.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.status).toBe('DRAFT');
    expect(row.publicToken).toBe(a.publicToken);
  });
});

describe('thư mục', () => {
  it('thêm thư mục theo thứ tự; trùng tên trả 409; tên rỗng trả 400', async () => {
    const a = await createAlbum(cookie);
    const res = await request(t.http())
      .post(`/api/albums/${a.id}/folders`)
      .set('Cookie', cookie)
      .send({ name: 'Pre-wedding' })
      .expect(201);
    expect(res.body).toMatchObject({ name: 'Pre-wedding', sortOrder: 1 });
    await request(t.http()).post(`/api/albums/${a.id}/folders`).set('Cookie', cookie).send({ name: 'Pre-wedding' }).expect(409);
    await request(t.http()).post(`/api/albums/${a.id}/folders`).set('Cookie', cookie).send({ name: ' ' }).expect(400);
  });
});

describe('xoá album', () => {
  it('xoá trả 204 và album biến mất', async () => {
    const a = await createAlbum(cookie);
    await request(t.http()).delete(`/api/albums/${a.id}`).set('Cookie', cookie).expect(204);
    await request(t.http()).get(`/api/albums/${a.id}`).set('Cookie', cookie).expect(404);
    expect(await t.prisma.folder.count()).toBe(0);
  });
});

describe('gói chụp của album', () => {
  const path = '/api/studio/album-templates';
  const input = { name: 'Gói kỷ niệm', quota: 30, selectionDays: 7, welcomeMessage: null, folderNames: [] };

  it('lưu số lượng ảnh in trên album riêng với gói chụp', async () => {
    const created = await request(t.http()).post(path).set('Cookie', cookie)
      .send({ ...input, gatePhotoCount: 1, tablePhotoCount: 3 }).expect(201);
    const { id: albumTemplateId } = created.body as AlbumTemplate;
    const album = await createAlbum(cookie, { albumTemplateId, gatePhotoCount: 0 });
    expect(album).toMatchObject({ gatePhotoCount: 0, tablePhotoCount: 3 });

    await request(t.http()).put(`${path}/${albumTemplateId}`).set('Cookie', cookie)
      .send({ ...input, gatePhotoCount: 2, tablePhotoCount: 5 }).expect(200);
    const saved = await request(t.http()).get(`/api/albums/${album.id}`).set('Cookie', cookie).expect(200);
    expect(saved.body).toMatchObject({ gatePhotoCount: 0, tablePhotoCount: 3 });
    await request(t.http()).patch(`/api/albums/${album.id}`).set('Cookie', cookie)
      .send({ gatePhotoCount: 4, tablePhotoCount: 0 }).expect(200);
    await request(t.http()).patch(`/api/albums/${album.id}`).set('Cookie', cookie)
      .send({ gatePhotoCount: 1.5, tablePhotoCount: 6 }).expect(400);
    const updated = await request(t.http()).get(`/api/albums/${album.id}`).set('Cookie', cookie).expect(200);
    expect(updated.body).toMatchObject({ gatePhotoCount: 4, tablePhotoCount: 0 });
    const packageList = await request(t.http()).get(path).set('Cookie', cookie).expect(200);
    expect(packageList.body).toEqual([expect.objectContaining({ id: albumTemplateId, gatePhotoCount: 2, tablePhotoCount: 5 })]);
    await request(t.http()).post('/api/albums').set('Cookie', cookie)
      .send({ code: 'IN-01', title: 'Album', tablePhotoCount: -1 }).expect(400);
  });

  it('lưu số ảnh cổng và ảnh để bàn riêng, giữ số cũ nếu người gọi không gửi lại', async () => {
    const created = await request(t.http()).post(path).set('Cookie', cookie).send(input).expect(201);
    const template = created.body as AlbumTemplate;
    expect(template).toMatchObject({ gatePhotoCount: 0, tablePhotoCount: 0 });
    const endpoint = `${path}/${template.id}`;

    await request(t.http()).put(endpoint).set('Cookie', cookie)
      .send({ ...input, gatePhotoCount: 1, tablePhotoCount: 3 }).expect(200);
    await request(t.http()).put(endpoint).set('Cookie', cookie).send({ ...input, gatePhotoCount: -1 }).expect(400);
    await request(t.http()).put(endpoint).set('Cookie', cookie).send({ ...input, tablePhotoCount: 1.5 }).expect(400);
    await request(t.http()).put(endpoint).set('Cookie', cookie).send(input).expect(200);
    const list = (await request(t.http()).get(path).set('Cookie', cookie).expect(200)).body as AlbumTemplate[];
    expect(list[0]).toMatchObject({ gatePhotoCount: 1, tablePhotoCount: 3 });
  });

  it('xoay vòng 10 màu pastel theo thứ tự, kể cả khi tạo đồng thời', async () => {
    const responses = await Promise.all(Array.from({ length: 14 }, (_, index) =>
      request(t.http()).post(path).set('Cookie', cookie).send({ ...input, name: `Gói ${index}` }).expect(201)));
    const colors = responses.map(({ body }) => (body as AlbumTemplate).color);
    expect(colors).toHaveLength(14);
    expect(new Set(colors).size).toBe(10);
    const palette = ALBUM_PACKAGE_PALETTE.map(({ color }) => color);
    expect(colors.sort()).toEqual([...palette, ...palette.slice(0, 4)].sort());
  });

  it('gắn gói cho album cũ, giữ số ảnh và dùng cùng màu trong danh sách album', async () => {
    const response = await request(t.http()).post(path).set('Cookie', cookie).send(input).expect(201);
    const template = response.body as AlbumTemplate;
    const badge = { id: template.id, name: template.name, color: template.color, quota: 30, customized: false };

    const album = await createAlbum(cookie, { albumTemplateId: template.id, quota: 30 });
    expect(album.albumPackage).toEqual(badge);
    const custom = await createAlbum(cookie, { quota: 35, allowDownload: false });
    expect(custom.albumPackage).toBeNull();
    const linked = await request(t.http()).patch(`/api/albums/${custom.id}`).set('Cookie', cookie)
      .send({ albumTemplateId: template.id }).expect(200);
    expect(linked.body).toMatchObject({
      quota: 35, allowDownload: false, selectionDeadline: custom.selectionDeadline,
      albumPackage: { ...badge, customized: true },
    });

    await request(t.http()).put(`${path}/${template.id}`).set('Cookie', cookie)
      .send({ ...input, quota: 40 }).expect(200);
    const list = (await request(t.http()).get('/api/albums').set('Cookie', cookie).expect(200)).body as AlbumSummary[];
    expect(list.find((item) => item.id === album.id)?.albumPackage).toEqual(badge);
    expect(list.find((item) => item.id === custom.id)?.albumPackage?.customized).toBe(true);

    const other = await registerStudio(t);
    await request(t.http()).post('/api/albums').set('Cookie', other.cookie)
      .send({ code: 'TEST', title: 'Album', albumTemplateId: template.id }).expect(404);
    const otherAlbum = await createAlbum(other.cookie);
    await request(t.http()).patch(`/api/albums/${otherAlbum.id}`).set('Cookie', other.cookie)
      .send({ albumTemplateId: template.id }).expect(404);

    await request(t.http()).delete(`${path}/${template.id}`).set('Cookie', cookie).expect(204);
    const saved = (await request(t.http()).get(`/api/albums/${album.id}`).set('Cookie', cookie).expect(200)).body as AlbumDetail;
    expect(saved.albumPackage).toBeNull();
    expect(saved.quota).toBe(30);
  });
});

describe('mã album gợi ý', () => {
  const suggestion = async (c = cookie) =>
    (await request(t.http()).get('/api/albums/next-code').set('Cookie', c).expect(200)).body as NextAlbumCode;
  const nextCode = async (c = cookie) => (await suggestion(c)).code;

  it('album đầu tiên trong ngày là YYMMDD-001 (giờ VN)', async () => {
    expect(await nextCode()).toBe(`${albumCodePrefix(new Date())}001`);
  });

  it('lấy số lớn nhất trong ngày + 1, bỏ qua mã tự đặt và mã ngày khác', async () => {
    const prefix = albumCodePrefix(new Date());
    for (const code of [`${prefix}001`, `${prefix}005`, `${prefix}abc`, '000101-009', 'DH CD TRANG']) {
      await createAlbum(cookie, { code });
    }
    expect(await nextCode()).toBe(`${prefix}006`);
  });

  it('mỗi studio đánh số riêng', async () => {
    const other = await registerStudio(t);
    await createAlbum(other.cookie, { code: `${albumCodePrefix(new Date())}004` });
    expect(await nextCode()).toBe(`${albumCodePrefix(new Date())}001`);
    expect(await nextCode(other.cookie)).toBe(`${albumCodePrefix(new Date())}005`);
  });

  it('gợi ý thiết lập từ album đứng đầu danh sách của studio', async () => {
    expect((await suggestion()).defaults).toBeUndefined();
    const earlier = await createAlbum(cookie, { quota: 10 });
    await t.prisma.album.update({ where: { id: earlier.id }, data: { createdAt: new Date(Date.now() - DAY) } });
    const latest = await createAlbum(cookie, {
      quota: 36, allowDownload: false, selectionDeadline: iso(14 * DAY), storageExpiresAt: null, pin: '1234',
    });
    const other = await registerStudio(t);
    await createAlbum(other.cookie, { quota: 50 });

    expect((await suggestion()).defaults).toEqual({
      quota: 36, allowDownload: false, selectionDeadline: latest.selectionDeadline,
      storageExpiresAt: null, createdAt: latest.createdAt,
    });
  });

  it('chưa đăng nhập 401', async () => {
    await request(t.http()).get('/api/albums/next-code').expect(401);
  });
});

describe('PIN hiện cho studio', () => {
  it('đặt PIN khi tạo thì studio xem lại được, ở cả danh sách', async () => {
    const album = await createAlbum(cookie, { pin: '024680' });
    expect(album).toMatchObject({ hasPin: true, pin: '024680' });
    const list = (await request(t.http()).get('/api/albums').set('Cookie', cookie).expect(200)).body as AlbumSummary[];
    expect(list[0]?.pin).toBe('024680');
  });

  it('đổi PIN và bỏ PIN', async () => {
    const album = await createAlbum(cookie, { pin: '1111' });
    const changed = await request(t.http()).patch(`/api/albums/${album.id}`).set('Cookie', cookie).send({ pin: '2222' }).expect(200);
    expect(changed.body as AlbumDetail).toMatchObject({ hasPin: true, pin: '2222' });
    const removed = await request(t.http()).patch(`/api/albums/${album.id}`).set('Cookie', cookie).send({ pin: null }).expect(200);
    expect(removed.body as AlbumDetail).toMatchObject({ hasPin: false, pin: null });
  });

  it('album cũ chỉ có hash: hasPin true nhưng pin null', async () => {
    const album = await createAlbum(cookie, { pin: '1234' });
    await t.prisma.album.update({ where: { id: album.id }, data: { pin: null } });
    const res = await request(t.http()).get(`/api/albums/${album.id}`).set('Cookie', cookie).expect(200);
    expect(res.body as AlbumDetail).toMatchObject({ hasPin: true, pin: null });
  });

  it('API khách không bao giờ trả PIN', async () => {
    const album = await createAlbum(cookie, { pin: '135790' });
    await t.prisma.album.update({ where: { id: album.id }, data: { status: 'SENT' } });
    const locked = await request(t.http()).get(`/api/public/a/${album.publicToken}`);
    expect(JSON.stringify(locked.body)).not.toContain('135790');
    const agent = request.agent(t.http());
    await agent.post(`/api/public/a/${album.publicToken}/unlock`).send({ pin: '135790' }).expect(204);
    const view = await agent.get(`/api/public/a/${album.publicToken}`).expect(200);
    expect(JSON.stringify(view.body)).not.toContain('135790');
  });
});

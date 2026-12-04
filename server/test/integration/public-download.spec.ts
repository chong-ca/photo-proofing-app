import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import sharp from 'sharp';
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

/**
 * Đọc zip bằng zipfile của Python: nó giải mã tên theo cờ UTF-8 trong header, nên tên tiếng Việt
 * chỉ đọc đúng khi zip đánh dấu UTF-8 — cũng là điều Windows Explorer/macOS cần để không ra "???".
 */
function inspectZip(bytes: Buffer): { names: string[]; read: (name: string) => Buffer } {
  const dir = mkdtempSync(join(tmpdir(), 'proofing-zip-'));
  try {
    const file = join(dir, 'a.zip');
    writeFileSync(file, bytes);
    const script =
      'import base64,json,sys,zipfile\n' +
      'z=zipfile.ZipFile(sys.argv[1]); z.testzip()\n' +
      'print(json.dumps([[i.filename, base64.b64encode(z.read(i)).decode()] for i in z.infolist()]))';
    const out = execFileSync('python3', ['-I', '-c', script, file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const entries = JSON.parse(out) as [string, string][];
    const contents = new Map(entries.map(([n, b64]) => [n, Buffer.from(b64, 'base64')]));
    return { names: entries.map(([n]) => n), read: (name) => contents.get(name) ?? Buffer.alloc(0) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const allowDownload = { allowDownload: true };

describe('tải ảnh', () => {
  it('studio tắt allowDownload: 403', async () => {
    const a = await createSentAlbum(t, cookie, { body: { allowDownload: false } });
    await guest(t, a.publicToken).download('scope=all&size=web').expect(403);
  });

  it('tải tất cả bản web: zip hợp lệ, tên file .webp, nội dung là WebP 1600 đã tạo khi upload', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 3, body: { ...allowDownload, title: 'Cưới Trang & Tín' } });
    const res = await guest(t, a.publicToken).download('scope=all&size=web').expect(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toContain("filename*=UTF-8''cuoi-trang-tin.zip");
    const zip = inspectZip(res.body as Buffer);
    expect(zip.names).toEqual(['IMG_0001.webp', 'IMG_0002.webp', 'IMG_0003.webp']);
    const meta = await sharp(zip.read('IMG_0003.webp')).metadata();
    expect(meta.format).toBe('webp');
  });

  it('tải bản gốc: đúng từng byte file gốc trên kho', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 2, body: allowDownload });
    const res = await guest(t, a.publicToken).download('scope=all&size=original').expect(200);
    const zip = inspectZip(res.body as Buffer);
    expect(zip.names).toEqual(['IMG_0001.png', 'IMG_0002.png']);
    const photo = await t.prisma.photo.findFirstOrThrow({ where: { albumId: a.id, fileName: 'IMG_0002.png' } });
    expect(zip.read('IMG_0002.png').equals(await t.storage.getBytes(photo.storageKey))).toBe(true);
  });

  it('mặc định là scope=all, size=web', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: allowDownload });
    const res = await guest(t, a.publicToken).download('').expect(200);
    expect(inspectZip(res.body as Buffer).names).toEqual(['IMG_0001.webp']);
  });

  it('tải ảnh đã chọn: chỉ ảnh có người chọn, mỗi ảnh một lần dù nhiều người chọn', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 4, body: allowDownload });
    const x = guest(t, a.publicToken, '1.1.1.1');
    const y = guest(t, a.publicToken, '1.1.1.2');
    await x.join('X').expect(201);
    await y.join('Y').expect(201);
    await x.pick(a.photoIds[1] ?? '').expect(204);
    await y.pick(a.photoIds[1] ?? '').expect(204);
    await y.pick(a.photoIds[3] ?? '').expect(204);
    const res = await x.download('scope=picked&size=web').expect(200);
    expect(res.headers['content-disposition']).toContain('-da-chon.zip');
    expect(inspectZip(res.body as Buffer).names).toEqual(['IMG_0002.webp', 'IMG_0004.webp']);
  });

  it('chưa chọn ảnh nào mà tải ảnh đã chọn: 422', async () => {
    const a = await createSentAlbum(t, cookie, { body: allowDownload });
    await guest(t, a.publicToken).download('scope=picked').expect(422);
  });

  it('tham số sai: 400', async () => {
    const a = await createSentAlbum(t, cookie, { body: allowDownload });
    await guest(t, a.publicToken).download('scope=everything').expect(400);
    await guest(t, a.publicToken).download('size=raw').expect(400);
  });

  it('nhiều thư mục: giữ thư mục trong zip, ảnh trùng tên ở hai thư mục không đè nhau', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 2, body: allowDownload });
    const folder = await request(t.http())
      .post(`/api/albums/${a.id}/folders`)
      .set('Cookie', cookie)
      .send({ name: 'Phóng sự' })
      .expect(201);
    const folderId = (folder.body as { id: string }).id;
    await t.prisma.photo.update({ where: { id: a.photoIds[1] ?? '' }, data: { folderId, fileName: 'IMG_0001.png' } });

    const res = await guest(t, a.publicToken).download('scope=all&size=original').expect(200);
    expect(inspectZip(res.body as Buffer).names.sort()).toEqual(['Phóng sự/IMG_0001.png', 'Ảnh/IMG_0001.png'].sort());
  });

  it('album có PIN: chưa mở khoá thì 401, mở rồi thì tải được', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: { ...allowDownload, pin: '2468' } });
    const g = guest(t, a.publicToken);
    await g.download('scope=all').expect(401);
    await g.unlock('2468').expect(204);
    await g.download('scope=all').expect(200);
  });

  it('vẫn tải được sau khi chốt và sau hạn chọn (tải không phụ thuộc trạng thái chọn)', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: allowDownload });
    const g = guest(t, a.publicToken);
    await g.join('X').expect(201);
    await g.pick(a.photoIds[0] ?? '').expect(204);
    await g.submit().expect(200);
    await g.download('scope=picked').expect(200);
  });
});

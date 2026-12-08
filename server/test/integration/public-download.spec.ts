import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable, type Readable } from 'node:stream';
import request from 'supertest';
import sharp from 'sharp';
import { createSentAlbum, createTestApp, guest, plainPng, registerStudio, uploadEdited, type TestApp } from '../app.js';
import { DownloadService } from '../../src/public/download.service.js';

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
  vi.restoreAllMocks();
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

/** API chỉ trả 302 sang URL ký sẵn của kho; tải tiếp theo URL đó như trình duyệt sẽ làm. */
async function fetchFromStorage(location: unknown): Promise<{ bytes: Buffer; headers: Headers }> {
  const res = await fetch(String(location));
  expect(res.status).toBe(200);
  return { bytes: Buffer.from(await res.arrayBuffer()), headers: res.headers };
}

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

describe('tải một ảnh', () => {
  it('chuyển hướng sang kho: đúng từng byte ảnh gốc, tải xuống với tên file gốc', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 2, body: allowDownload });
    const photoId = a.photoIds[1] ?? '';
    const res = await guest(t, a.publicToken).downloadPhoto(photoId).expect(302);
    // URL tải là quyền truy cập tạm: không cho trình duyệt hay proxy nhớ lại câu trả lời này.
    expect(res.headers['cache-control']).toBe('no-store');

    const file = await fetchFromStorage(res.headers.location);
    const photo = await t.prisma.photo.findUniqueOrThrow({ where: { id: photoId } });
    expect(file.bytes.equals(await t.storage.getBytes(photo.storageKey))).toBe(true);
    expect(file.headers.get('content-type')).toBe('image/png');
    expect(file.headers.get('content-disposition')).toBe(`attachment; filename="IMG_0002.png"; filename*=UTF-8''IMG_0002.png`);
  });

  it('URL tải chỉ có hạn vài phút, không dùng lại được lâu như URL xem ảnh', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: allowDownload });
    const res = await guest(t, a.publicToken).downloadPhoto(a.photoIds[0] ?? '').expect(302);
    const expires = Number(new URL(String(res.headers.location)).searchParams.get('X-Amz-Expires'));
    expect(expires).toBeGreaterThan(0);
    expect(expires).toBeLessThanOrEqual(5 * 60);
  });

  it('tên file tiếng Việt: có tên dự phòng ASCII và tên UTF-8 đúng', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: allowDownload });
    const photoId = a.photoIds[0] ?? '';
    await t.prisma.photo.update({ where: { id: photoId }, data: { fileName: 'Cô dâu "đẹp".png' } });
    const res = await guest(t, a.publicToken).downloadPhoto(photoId).expect(302);
    const header = String((await fetchFromStorage(res.headers.location)).headers.get('content-disposition'));
    expect(header).toContain(`filename*=UTF-8''${encodeURIComponent('Cô dâu "đẹp".png')}`);
    expect(header).toMatch(/^attachment; filename="[\x20-\x7e]+"; /);
    expect(header).not.toContain('"đẹp"');
  });

  it('đã giao bản sửa: tải bản sửa; ảnh chưa có bản sửa vẫn ra ảnh gốc', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 2, body: allowDownload });
    const editedBytes = await plainPng(320, 200);
    await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', editedBytes)).req().expect(201);
    await t.prisma.album.update({ where: { id: a.id }, data: { status: 'DELIVERED' } });
    const g = guest(t, a.publicToken);

    const edited = await g.downloadPhoto(a.photoIds[0] ?? '').expect(302);
    expect((await fetchFromStorage(edited.headers.location)).bytes.equals(editedBytes)).toBe(true);

    const second = await t.prisma.photo.findUniqueOrThrow({ where: { id: a.photoIds[1] ?? '' } });
    const original = await g.downloadPhoto(second.id).expect(302);
    expect((await fetchFromStorage(original.headers.location)).bytes.equals(await t.storage.getBytes(second.storageKey))).toBe(true);
  });

  it('có bản sửa nhưng chưa giao: khách vẫn chỉ nhận ảnh gốc', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: allowDownload });
    await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng(320, 200))).req().expect(201);
    const photo = await t.prisma.photo.findUniqueOrThrow({ where: { id: a.photoIds[0] ?? '' } });
    const res = await guest(t, a.publicToken).downloadPhoto(photo.id).expect(302);
    expect((await fetchFromStorage(res.headers.location)).bytes.equals(await t.storage.getBytes(photo.storageKey))).toBe(true);
  });

  it('studio tắt allowDownload: 403, không lộ URL kho', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: { allowDownload: false } });
    const res = await guest(t, a.publicToken).downloadPhoto(a.photoIds[0] ?? '').expect(403);
    expect(res.headers.location).toBeUndefined();
  });

  it('ảnh của album khác hoặc id bản sửa: 404; id không phải uuid: 400', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: allowDownload });
    const b = await createSentAlbum(t, cookie, { photoCount: 1, body: allowDownload });
    const edited = (await (await uploadEdited(t, cookie, a.id, 'IMG_0001.png', await plainPng())).req().expect(201)).body as { id: string };
    await t.prisma.album.update({ where: { id: a.id }, data: { status: 'DELIVERED' } });
    const g = guest(t, a.publicToken);
    await g.downloadPhoto(b.photoIds[0] ?? '').expect(404);
    await g.downloadPhoto(edited.id).expect(404);
    await g.downloadPhoto('khong-phai-uuid').expect(400);
  });

  it('album có PIN: chưa mở khoá thì 401, mở rồi thì tải được', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: { ...allowDownload, pin: '2468' } });
    const g = guest(t, a.publicToken);
    const locked = await g.downloadPhoto(a.photoIds[0] ?? '').expect(401);
    expect(locked.headers.location).toBeUndefined();
    await g.unlock('2468').expect(204);
    await g.downloadPhoto(a.photoIds[0] ?? '').expect(302);
  });
});

describe('khách ngắt kết nối khi đang tải zip', () => {
  it('dừng ngay: không treo chờ, không mở tiếp file còn lại, đóng kết nối đang đọc từ kho', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1, body: allowDownload });
    // File đủ lớn để zip chưa ghi xong thì đầu nhận đã đóng.
    const big = Buffer.alloc(8 * 1024 * 1024, 7);
    const entries = [];
    for (let i = 0; i < 3; i++) {
      const key = `albums/${a.id}/originals/big-${i}.bin`;
      await t.storage.put(key, big, 'application/octet-stream');
      entries.push({ key, name: `big-${i}.bin` });
    }

    const opened: Readable[] = [];
    const realGetStream = t.storage.getStream.bind(t.storage);
    vi.spyOn(t.storage, 'getStream').mockImplementation(async (key: string) => {
      const body = await realGetStream(key);
      opened.push(body);
      return body;
    });
    // Như trình duyệt huỷ tải: nhận được chút dữ liệu đầu rồi đóng kết nối.
    const out = new Writable({
      write(_chunk, _encoding, callback) {
        callback();
        this.destroy();
      },
    });

    const outcome = await Promise.race([
      t.app.get(DownloadService).stream({ fileName: 'a.zip', entries }, out).then(() => 'đã dừng'),
      new Promise<string>((resolve) => setTimeout(() => resolve('treo'), 5000)),
    ]);

    expect(outcome).toBe('đã dừng');
    expect(opened.length).toBeLessThan(entries.length);
    expect(opened.map((body) => body.destroyed)).toEqual(opened.map(() => true));
  });

  it('tải trọn vẹn thì mọi file đều được đọc hết và đầu nhận kết thúc bình thường', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 2, body: allowDownload });
    const plan = await t.prisma.photo.findMany({ where: { albumId: a.id }, orderBy: { fileName: 'asc' } });
    const chunks: Buffer[] = [];
    const out = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        chunks.push(chunk);
        callback();
      },
    });
    await t.app.get(DownloadService).stream({ fileName: 'a.zip', entries: plan.map((p) => ({ key: p.storageKey, name: p.fileName })) }, out);
    expect(out.writableFinished).toBe(true);
    expect(inspectZip(Buffer.concat(chunks)).names).toEqual(['IMG_0001.png', 'IMG_0002.png']);
  });
});

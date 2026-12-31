// Dùng bởi drill.sh: ghi dữ liệu như một studio thật, rồi kiểm tra lại sau khi khôi phục.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import sharp from 'sharp';

const BASE = 'http://caddy/api';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function call(path, { cookie, body, method = body ? 'POST' : 'GET' } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  assert.ok(res.ok, `${method} ${path}: HTTP ${res.status} ${text.slice(0, 200)}`);
  return { data: text ? JSON.parse(text) : null, cookie: res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
}

async function upload(cookie, album, fileName, width) {
  const bytes = await sharp({ create: { width, height: 800, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 20 }, background: '#888' } }).jpeg().toBuffer();
  const { data } = await call(`/albums/${album.id}/uploads`, { cookie, body: {
    kind: 'ORIGINAL', folderId: album.folderId, files: [{ fileName, contentType: 'image/jpeg', sizeBytes: bytes.length }],
  } });
  const target = data.uploads[0];
  const put = await fetch(target.url, { method: 'PUT', body: bytes, headers: { 'Content-Type': 'image/jpeg' } });
  assert.equal(put.status, 200, `PUT ${fileName}: ${await put.text()}`);
  const { data: photo } = await call(`/albums/${album.id}/photos`, { cookie, body: {
    kind: 'ORIGINAL', folderId: album.folderId, key: target.key, fileName,
  } });
  return photo.id;
}

async function download(token, photoId) {
  const res = await fetch(`${BASE}/public/a/${token}/photos/${photoId}/download`);
  assert.ok(res.ok, `Tải ảnh ${photoId}: HTTP ${res.status}`);
  return sha(Buffer.from(await res.arrayBuffer()));
}

const login = async (state) => (await call('/auth/login', { body: { email: state.email, password: state.password } })).cookie;

const [command] = process.argv.slice(2);
if (command === 'seed') {
  const account = { email: `drill-${randomBytes(4).toString('hex')}@studio.test`, password: randomBytes(16).toString('hex') };
  const { cookie } = await call('/auth/register', { body: { studioName: 'Studio diễn tập', ...account } });
  const { data } = await call('/albums', { cookie, body: { code: 'DRILL', title: 'Album diễn tập', allowDownload: true } });
  const album = { id: data.id, token: data.publicToken, folderId: data.folders[0].id };
  const ids = [];
  // Ảnh 4000px đi qua đường thu nhỏ của server, hai ảnh kia giữ nguyên file.
  for (const [name, width] of [['A_1.jpg', 1200], ['A_2.jpg', 2400], ['A_3.jpg', 4000]]) ids.push(await upload(cookie, album, name, width));
  await call(`/albums/${album.id}/send`, { cookie, method: 'POST' });
  const photos = {};
  for (const id of ids) photos[id] = await download(album.token, id);
  console.log(JSON.stringify({ ...account, album, photos }));
} else {
  const state = JSON.parse(process.env.DRILL_STATE);
  if (command === 'add') {
    // Ảnh lên sau bản backup cuối: DB khôi phục sẽ không biết ảnh này.
    await upload(await login(state), state.album, 'SAU_BACKUP.jpg', 1000);
    console.log('Đã thêm 1 ảnh sau bản backup');
  } else if (command === 'verify') {
    await login(state);
    const { data } = await call(`/public/a/${state.album.token}`);
    assert.deepEqual(data.photos.map((p) => p.id).sort(), Object.keys(state.photos).sort());
    for (const [id, hash] of Object.entries(state.photos)) assert.equal(await download(state.album.token, id), hash);
    for (const photo of data.photos) assert.ok((await fetch(photo.thumbUrl)).ok, 'thumbnail');
    console.log(`Đăng nhập được, album đủ ${data.photos.length} ảnh, từng byte khớp`);
  } else throw new Error('Lệnh không hợp lệ');
}

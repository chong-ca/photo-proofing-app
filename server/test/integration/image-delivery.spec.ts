import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSentAlbum, createTestApp, guest, registerStudio, type TestApp } from '../app.js';
import { thumbKey } from '../../src/storage/storage-keys.js';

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

interface ViewBody {
  coverUrl: string | null;
  photos: { id: string; thumbUrl: string; previewUrl: string }[];
}

describe('URL ảnh cho trình duyệt', () => {
  it('giữ nguyên suốt một ngày (UTC) để trình duyệt dùng lại cache, sang ngày mới thì đổi', async () => {
    const key = thumbKey('00000000-0000-7000-8000-000000000001', '00000000-0000-7000-8000-000000000002', 480);
    vi.useFakeTimers({ toFake: ['Date'] });

    vi.setSystemTime(new Date('2026-12-05T00:00:00.000Z'));
    const atMidnight = await t.storage.presignGet(key);
    vi.setSystemTime(new Date('2026-12-05T23:59:59.999Z'));
    const beforeNextDay = await t.storage.presignGet(key);
    vi.setSystemTime(new Date('2026-12-06T00:00:00.000Z'));
    const nextDay = await t.storage.presignGet(key);

    expect(beforeNextDay).toBe(atMidnight);
    expect(nextDay).not.toBe(atMidnight);
  });

  it('URL nhận ở phút cuối của ngày vẫn còn hạn ít nhất 24 giờ', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T23:59:59.999Z'));
    const url = new URL(await t.storage.presignGet('albums/x/thumbs/y-480.webp'));

    expect(url.searchParams.get('X-Amz-Date')).toBe('20261205T000000Z');
    const validForSeconds = Number(url.searchParams.get('X-Amz-Expires'));
    expect(validForSeconds).toBeGreaterThanOrEqual(48 * 60 * 60);
  });

  it('hai key khác nhau ra hai URL khác nhau', async () => {
    const a = await t.storage.presignGet('albums/x/thumbs/a-480.webp');
    const b = await t.storage.presignGet('albums/x/thumbs/b-480.webp');
    expect(a).not.toBe(b);
    expect(new URL(a).pathname).toContain('a-480.webp');
    expect(new URL(b).pathname).toContain('b-480.webp');
  });

  it('kho trả ảnh kèm Cache-Control dài hạn: lần xem sau không tải lại', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 1 });
    const body = (await guest(t, a.publicToken).view().expect(200)).body as ViewBody;
    const photo = body.photos[0];
    if (!photo) throw new Error('Album không có ảnh');

    for (const url of [photo.thumbUrl, photo.previewUrl]) {
      const res = await fetch(url);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/webp');
      expect(res.headers.get('cache-control')).toBe('private, max-age=86400, immutable');
    }
  });

  it('khách mở lại album nhận đúng các URL cũ; ảnh đã xoá thì URL không còn tải được', async () => {
    const a = await createSentAlbum(t, cookie, { photoCount: 2 });
    const g = guest(t, a.publicToken);
    const first = (await g.view().expect(200)).body as ViewBody;
    const second = (await g.view().expect(200)).body as ViewBody;
    expect(second.photos.map((p) => [p.thumbUrl, p.previewUrl])).toEqual(first.photos.map((p) => [p.thumbUrl, p.previewUrl]));

    const removed = first.photos[0];
    if (!removed) throw new Error('Album không có ảnh');
    await t.storage.deleteKeys([thumbKey(a.id, removed.id, 480)]);
    expect((await fetch(removed.thumbUrl)).status).toBe(404);
  });
});

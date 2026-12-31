import sharp from 'sharp';
import { expect, test } from '../support/fixtures.js';

test('trình duyệt thu ảnh lớn về 3000px trước khi gửi, giữ tên file, chiều xoay và giờ chụp', async ({ page, context, studio }) => {
  const album = await studio.createAlbum();
  await studio.signIn(context);
  await page.goto(`/studio/albums/${album.id}`);
  await page.getByRole('tab', { name: 'Upload' }).click();
  await expect(page.getByText('không lưu file gốc')).toBeVisible();

  // Nửa trên đỏ, nửa dưới xanh khi đã xoay đúng theo orientation 6.
  const left = await sharp({ create: { width: 2500, height: 3000, channels: 3, background: '#d02020' } }).png().toBuffer();
  const source = await sharp({ create: { width: 5000, height: 3000, channels: 3, background: '#2020d0' } })
    .composite([{ input: left, left: 0, top: 0 }])
    .jpeg({ quality: 100 })
    .withExif({ IFD2: { DateTimeOriginal: '2026:11:25 08:30:00' } })
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const put = page.waitForRequest((request) => request.method() === 'PUT' && request.url().includes('/originals/'));
  const finalized = page.waitForResponse((response) => new URL(response.url()).pathname === `/api/albums/${album.id}/photos`);
  await page.getByLabel('Chọn ảnh từ máy').setInputFiles({ name: 'NTH_0001.JPG', mimeType: 'image/jpeg', buffer: source });

  const sent = Number((await (await put).allHeaders())['content-length']);
  const photo = (await (await finalized).json()) as { width: number; height: number; takenAt: string; fileName: string; sizeBytes: number; previewUrl: string };
  expect(photo).toMatchObject({ width: 1800, height: 3000, fileName: 'NTH_0001.JPG', takenAt: '2026-11-25T01:30:00.000Z' });
  // Server nhận đúng file trình duyệt đã thu nhỏ, không phải tự thu nhỏ lại.
  expect(photo.sizeBytes).toBe(sent);
  const preview = sharp(await (await page.request.get(photo.previewUrl)).body());
  const { data, info } = await preview.raw().toBuffer({ resolveWithObject: true });
  const at = (y: number) => Array.from(data.subarray((y * info.width + 10) * info.channels, (y * info.width + 10) * info.channels + 3));
  expect(at(10)[0]).toBeGreaterThan(150);
  expect(at(info.height - 10)[2]).toBeGreaterThan(150);
});

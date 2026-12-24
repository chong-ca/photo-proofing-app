import { expect, openAsGuest, pick, test, unpick } from '../support/fixtures.js';

test('khách chưa đặt tên thả tim ngay, reload giữ phiên và Studio vẫn thống kê được', async ({ page, browser, studio }) => {
  const album = await studio.sentAlbum({}, ['IMG_0001.jpg', 'IMG_0002.jpg']);
  await openAsGuest(page, album);
  await pick(page, 'IMG_0001.jpg');
  await expect(page.getByRole('dialog', { name: 'Bạn là ai trong nhà?' })).toHaveCount(0);
  const first = await (await page.request.get(`/api/public/a/${album.publicToken}`)).json() as { me: { id: string }; pickedCount: number };
  expect(first.me.id).toBeTruthy();
  expect(first.pickedCount).toBe(1);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Bỏ chọn IMG_0001.jpg' })).toBeVisible();
  await pick(page, 'IMG_0002.jpg');
  const next = await (await page.request.get(`/api/public/a/${album.publicToken}`)).json() as { me: { id: string }; pickedCount: number };
  expect(next.me.id).toBe(first.me.id);
  expect(next.pickedCount).toBe(2);
  await unpick(page, 'IMG_0001.jpg');

  const other = await browser.newContext();
  try {
    const guest = await other.newPage();
    await openAsGuest(guest, album);
    await pick(guest, 'IMG_0001.jpg');
    const separate = await (await guest.request.get(`/api/public/a/${album.publicToken}`)).json() as { me: { id: string }; pickedCount: number };
    expect(separate.me.id).not.toBe(first.me.id);
    expect(separate.pickedCount).toBe(2);
    const detail = await (await studio.api.get(`/api/albums/${album.id}`)).json() as { choosers: { id: string }[]; photos: { pickedBy: string[] }[] };
    expect(detail.choosers).toHaveLength(2);
    expect(detail.photos.every((p) => p.pickedBy.length === 1)).toBe(true);
  } finally {
    await other.close();
  }
});

for (const mode of ['studio', 'guest'] as const) {
  test(`${mode}: mới/cũ theo createdAt khi thiếu EXIF, slide hai chiều và ảnh vuông góc`, async ({ page, context, studio }) => {
    const album = await studio.sentAlbum({}, ['IMG_0001.jpg', 'img_0001.png', 'IMG_0003.jpg']);
    const response = await studio.api.get(`/api/albums/${album.id}`);
    expect(response.ok()).toBe(true);
    const { photos } = await response.json() as { photos: { fileName: string; takenAt: string | null; createdAt: string }[] };
    expect(photos.every((p) => Number.isFinite(Date.parse(p.createdAt)))).toBe(true);
    expect(photos.find((p) => p.fileName === 'img_0001.png')?.takenAt).toBeNull();
    // Studio.upload trong fixture finalize tuần tự, ảnh không EXIF dùng createdAt.
    const sorted = [...photos].sort((a, b) => Date.parse(a.takenAt ?? a.createdAt) - Date.parse(b.takenAt ?? b.createdAt) || a.fileName.localeCompare(b.fileName, 'vi', { numeric: true, sensitivity: 'base' }));
    if (mode === 'studio') {
      await studio.signIn(context);
      await page.goto(`/studio/albums/${album.id}?tab=photos`);
    } else await openAsGuest(page, album);
    const sort = page.getByRole('combobox', { name: 'Sắp xếp' });
    const tiles = page.getByRole('button', { name: /^Xem ảnh/ });
    await sort.click();
    await page.getByRole('option', { name: 'Cũ nhất' }).click();
    await expect.poll(() => tiles.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')))).toEqual(sorted.map((p) => `Xem ảnh ${p.fileName}`));
    await sort.click();
    await page.getByRole('option', { name: 'Mới nhất' }).click();
    const reverse = [...sorted].sort((a, b) => Date.parse(b.takenAt ?? b.createdAt) - Date.parse(a.takenAt ?? a.createdAt) || a.fileName.localeCompare(b.fileName, 'vi', { numeric: true, sensitivity: 'base' }));
    await expect.poll(() => tiles.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')))).toEqual(reverse.map((p) => `Xem ảnh ${p.fileName}`));
    await expect.poll(() => tiles.first().evaluate((node) => getComputedStyle(node.closest('.rounded-photo') ?? node).borderRadius)).toBe('0px');
    const first = reverse[0]!.fileName;
    const second = reverse[1]!.fileName;
    await page.getByRole('button', { name: `Xem ảnh ${first}` }).click();
    const viewer = page.getByRole('dialog', { name: `Ảnh ${first}` });
    await expect(viewer.getByRole('img', { name: first })).toHaveCSS('border-radius', '0px');
    await page.evaluate(() => {
      document.body.dataset.viewerSlides = '';
      document.addEventListener('animationstart', (event) => {
        if (event.target instanceof HTMLElement && event.target.dataset.viewerSlideIn) {
          document.body.dataset.viewerSlides += event.target.dataset.viewerSlideIn + ',';
        }
      });
    });
    await viewer.getByRole('button', { name: 'Ảnh sau' }).click();
    const next = page.getByRole('dialog', { name: `Ảnh ${second}` });
    await expect(next).toBeVisible();
    await expect.poll(() => page.locator('body').getAttribute('data-viewer-slides')).toContain('next,');
    await next.getByRole('button', { name: 'Ảnh trước' }).click();
    await expect(viewer).toBeVisible();
    await expect.poll(() => page.locator('body').getAttribute('data-viewer-slides')).toContain('prev,');
    await expect(viewer.locator('[data-viewer-slide-out]')).toHaveCount(0);
  });
}

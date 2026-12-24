import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.js';

async function fitsViewport(page: Page, element: Locator) {
  await expect(element).toBeVisible();
  await expect.poll(() => element.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return rect.left >= 0 && rect.top >= 0 && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1;
  })).toBe(true);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test('Studio: guideline hiển thị đúng bước và đóng được trên desktop/mobile', async ({ page, context, studio }) => {
  await studio.signIn(context);
  await page.goto('/studio');
  const trigger = page.getByRole('button', { name: 'Hướng dẫn Studio' });
  if (process.env.VITE_UI_GUIDES_ENABLED !== 'true') {
    await expect(page.getByRole('link', { name: 'Tạo album', exact: true })).toBeVisible();
    await expect(trigger).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    return;
  }
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Tạo album cho khách' });
  await fitsViewport(page, dialog);
  await expect(page.locator('[data-dialog-spotlight]')).toBeVisible();
  await dialog.getByRole('button', { name: 'Tiếp theo' }).click();
  const search = page.getByRole('dialog', { name: 'Tìm và theo dõi album' });
  await fitsViewport(page, search);
  await search.getByRole('button', { name: 'Quay lại' }).click();
  await dialog.getByRole('button', { name: 'Bỏ qua' }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('Khách: hoàn thành guideline album và thao tác chọn ảnh trong viewer', async ({ page, studio }) => {
  const album = await studio.sentAlbum({ quota: 2 });
  const joined = await page.request.post(`/api/public/a/${album.publicToken}/choosers`, { data: { displayName: 'Khách thử' } });
  expect(joined.ok()).toBe(true);
  await page.goto(`/a/${album.publicToken}`);
  await expect(page.locator('main h1')).toHaveText(album.title);
  if (process.env.VITE_UI_GUIDES_ENABLED !== 'true') {
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Hướng dẫn', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Xem lại nhắc nhở tải ảnh' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const viewer = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await expect(viewer.getByRole('button', { name: 'Hướng dẫn xem ảnh' })).toHaveCount(0);
    await expect(viewer.getByRole('complementary', { name: 'Hướng dẫn thao tác trên ảnh' })).toHaveCount(0);
    await expect(viewer.getByRole('button', { name: 'Chọn ảnh', exact: true })).toBeVisible();
    return;
  }
  const reminder = page.getByRole('dialog', { name: 'Nhắc tải ảnh về lưu' });
  if (await reminder.isVisible()) await reminder.getByRole('button', { name: 'Đã hiểu' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Duyệt ảnh trong album');
  for (let step = 0; step < 8; step++) {
    await fitsViewport(page, dialog);
    const finish = dialog.getByRole('button', { name: 'Hoàn tất' });
    if (await finish.isVisible()) {
      await finish.click();
      break;
    }
    await dialog.getByRole('button', { name: 'Tiếp theo' }).click();
  }
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
  const viewer = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
  const guide = viewer.getByRole('complementary', { name: 'Hướng dẫn thao tác trên ảnh' });
  await fitsViewport(page, guide);
  await expect(guide).toHaveText(/Chọn ảnh bằng nút tim/);
  const saved = page.waitForResponse((response) => /\/picks\/[^/]+$/.test(new URL(response.url()).pathname) && response.request().method() === 'PUT');
  await viewer.getByRole('button', { name: 'Chọn ảnh', exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await expect(guide).toHaveText(/Xem ảnh trước hoặc ảnh tiếp theo/);
  await guide.getByRole('button', { name: 'Bỏ qua' }).click();
  await expect(guide).toHaveCount(0);
  await viewer.getByRole('button', { name: 'Đóng', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Bỏ chọn IMG_0001.jpg' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

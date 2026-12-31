import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';
import { expect, fixturePath, openAsGuest, pick, submitPicks, test } from '../support/fixtures.js';

interface StudioComment {
  body: string | null;
  drawing: { x: number; y: number }[][] | null;
  author: { name: string };
}

test('menu Studio trên điện thoại yêu cầu xác nhận đăng xuất', async ({ page, context, studio }) => {
  await studio.signIn(context);
  await page.goto('/studio');
  const logout = page.getByRole('button', { name: 'Đăng xuất', exact: true });
  const confirmation = page.getByRole('dialog', { name: 'Đăng xuất khỏi Studio?' });
  await expect(page.getByRole('button', { name: 'Menu Studio' })).toBeVisible();
  await expect(logout).toBeHidden();

  const openConfirmation = async () => {
    await page.getByRole('button', { name: 'Menu Studio' }).tap();
    const menu = page.getByRole('dialog', { name: 'Menu Studio' });
    const menuLogout = menu.getByRole('button', { name: 'Đăng xuất', exact: true });
    await expect(menuLogout).toHaveText('Đăng xuất');
    await menuLogout.tap();
    await expect(confirmation).toBeVisible();
  };

  await openConfirmation();
  await confirmation.getByRole('button', { name: 'Huỷ' }).tap();
  await expect(confirmation).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Album', exact: true })).toBeVisible();
  await openConfirmation();
  await confirmation.getByRole('button', { name: 'Đăng xuất' }).tap();
  await expect(page.getByRole('heading', { name: 'Đăng nhập studio' })).toBeVisible();
});

test('thanh Chốt bám đáy khi xem ảnh và dừng trước footer liên hệ', async ({ page, studio }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  const email = 'a'.repeat(55) + '@example.test';
  const settings = await studio.api.patch('/api/studio', { data: { phone: '0901234567', email } });
  expect(settings.ok()).toBe(true);
  const album = await studio.sentAlbum({ quota: 1 });
  await openAsGuest(page, album, 'Khách thử');
  await pick(page, 'IMG_0001.jpg');

  const submit = page.getByRole('button', { name: 'Chốt', exact: true });
  const footer = page.getByRole('contentinfo');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => submit.evaluate((button) => window.innerHeight - button.getBoundingClientRect().bottom)).toBeLessThanOrEqual(24);
  await expect(submit).toBeInViewport();

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => footer.evaluate((element) => element.getBoundingClientRect().top)).toBeGreaterThan(0);
  await expect.poll(async () => {
    const [contact, action] = await Promise.all([footer.boundingBox(), submit.boundingBox()]);
    return contact && action ? contact.y - (action.y + action.height) : 0;
  }).toBeGreaterThan(0);
  await expect.poll(() => footer.evaluate((element) => window.innerHeight - element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(1);
  await expect(footer.getByRole('link', { name: '0901234567' })).toBeInViewport();

  await page.setViewportSize({ width: 320, height: 640 });
  await expect(footer.getByRole('link', { name: email })).toBeVisible();
  const contactItems = footer.getByRole('listitem');
  const mobileItems = await contactItems.evaluateAll((items) => items.map((item) => ({
    top: item.getBoundingClientRect().top,
    bottom: item.getBoundingClientRect().bottom,
    separator: getComputedStyle(item, '::before').display,
  })));
  expect(mobileItems.map(({ separator }) => separator)).toEqual(['none', 'none']);
  expect(mobileItems[1]?.top).toBeGreaterThan(mobileItems[0]?.bottom ?? 0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await submit.tap();
  await expect(page.getByRole('dialog', { name: 'Mình chốt ảnh và gửi studio nhé?' })).toBeVisible();

  await page.setViewportSize({ width: 1024, height: 640 });
  await expect.poll(() => contactItems.evaluateAll((items) => items.map((item) => getComputedStyle(item, '::before').display)))
    .toEqual(['none', 'block']);
});

test('lịch chọn hạn trong Studio nằm gọn trong khung nhìn khi đổi kích thước', async ({ page, context, studio }) => {
  await studio.signIn(context);
  await page.setViewportSize({ width: 640, height: 844 });
  await page.goto('/studio/albums/new');

  const quantityInputsShareRow = async () => {
    const bounds = await Promise.all(['Số ảnh được chọn', 'Số lượng ảnh cổng', 'Số lượng ảnh để bàn']
      .map((label) => page.getByLabel(label).boundingBox()));
    if (bounds.some((box) => box === null)) return false;
    const tops = bounds.map((box) => box?.y ?? 0);
    return Math.max(...tops) - Math.min(...tops) < 1;
  };
  await expect.poll(quantityInputsShareRow).toBe(true);

  const fitsViewport = (calendar: Locator) => calendar.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return bounds.left >= 0 && bounds.right <= document.documentElement.clientWidth;
  });

  await page.getByRole('button', { name: 'Hạn lưu trữ' }).click();
  const storage = page.getByRole('dialog', { name: 'Chọn hạn lưu trữ' });
  await expect.poll(() => fitsViewport(storage)).toBe(true);

  await page.setViewportSize({ width: 236, height: 844 });
  await expect.poll(quantityInputsShareRow).toBe(true);
  await expect.poll(() => fitsViewport(storage)).toBe(true);
  await storage.getByRole('button', { name: 'Tháng sau' }).tap();
  await storage.getByRole('combobox', { name: 'Năm' }).tap();
  await expect(storage.getByRole('option', { selected: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Hạn chọn ảnh' }).tap();
  const selection = page.getByRole('dialog', { name: 'Chọn hạn chọn ảnh' });
  await expect.poll(() => fitsViewport(selection)).toBe(true);
  await selection.getByRole('button', { name: 'Hôm nay' }).tap();
  await expect(selection).toBeHidden();
});

test('studio tải ảnh HEIC lên từ bộ chọn ảnh trên điện thoại', async ({ page, context, studio }) => {
  const album = await studio.createAlbum();
  await studio.signIn(context);
  await page.goto(`/studio/albums/${album.id}`);
  await page.getByRole('tab', { name: 'Upload' }).click();

  const choosing = page.waitForEvent('filechooser');
  await page.getByText('Chọn ảnh từ máy', { exact: true }).tap();
  const picker = await choosing;
  expect(await picker.element().getAttribute('accept')).toContain('.heic');
  const original = readFileSync(fixturePath('IMG_0001.heic'));
  const finalized = page.waitForResponse((response) => new URL(response.url()).pathname === `/api/albums/${album.id}/photos`
    && response.request().method() === 'POST');
  await picker.setFiles({
    name: 'IMG_0001.HEIC',
    mimeType: 'application/octet-stream',
    buffer: original,
  });
  await expect(page.getByText('Xong 1/1')).toBeVisible();
  const { id: photoId } = (await (await finalized).json()) as { id: string };
  await studio.action(album, 'send');
  await openAsGuest(page, album);
  const tile = page.getByRole('button', { name: 'Xem ảnh IMG_0001.HEIC' });
  await expect(tile).toBeVisible();
  await expect.poll(() => tile.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480);
  const download = await page.request.get(`/api/public/a/${album.publicToken}/photos/${photoId}/download`);
  expect(download.ok()).toBe(true);
  // Kho chỉ giữ bản JPEG đổi từ HEIC, để máy nào của khách cũng mở được.
  expect(download.headers()['content-type']).toBe('image/jpeg');
  expect(download.headers()['content-disposition']).toContain('IMG_0001.jpg');
  expect((await sharp(await download.body()).metadata()).format).toBe('jpeg');
});

test('mobile thử lại file lỗi khi finalize, giữ nguyên file và key đã đưa lên kho', async ({ page, context, studio }) => {
  const album = await studio.createAlbum();
  await studio.signIn(context);
  await page.goto(`/studio/albums/${album.id}`);
  await page.getByRole('tab', { name: 'Upload' }).tap();

  const keys: string[] = [];
  let signingCalls = 0;
  await page.route(`**/api/albums/${album.id}/uploads`, async (route) => {
    signingCalls++;
    await route.continue();
  });
  await page.route(`**/api/albums/${album.id}/photos`, async (route) => {
    const body = route.request().postDataJSON() as { key: string };
    keys.push(body.key);
    if (keys.length === 1) await route.fulfill({ status: 429, json: { message: 'Thử lại sau' } });
    else await route.continue();
  });
  await page.getByLabel('Chọn ảnh từ máy').setInputFiles(fixturePath('IMG_0001.jpg'));
  await expect(page.getByRole('button', { name: 'Thử lại IMG_0001.jpg' })).toBeVisible();
  await page.getByRole('button', { name: 'Thử lại IMG_0001.jpg' }).tap();
  await expect(page.getByText('Xong 1/1')).toBeVisible();
  expect(signingCalls).toBe(1);
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
});

test('mobile có nút ảnh trước/sau khi đang so sánh, cả khách lẫn studio', async ({ page, context, studio }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const album = await studio.sentAlbum({ quota: 2 }, ['IMG_0001.jpg', 'IMG_0002.jpg']);
  await openAsGuest(page, album, 'Khách so sánh');
  await pick(page, 'IMG_0001.jpg');
  await pick(page, 'IMG_0002.jpg');
  await submitPicks(page);
  await studio.action(album, 'start-editing');
  await studio.upload(album, ['IMG_0001.jpg', 'IMG_0002.jpg'], 'EDITED');
  await studio.action(album, 'deliver');
  await openAsGuest(page, album);

  const verifyNavigation = async () => {
    await page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).tap();
    const first = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await expect(first.getByRole('slider')).toBeVisible();
    await expect(first.getByRole('button', { name: 'Ảnh sau' })).toBeInViewport({ ratio: 1 });
    await first.getByRole('button', { name: 'Ảnh sau' }).tap();
    const second = page.getByRole('dialog', { name: 'Ảnh IMG_0002.jpg' });
    await expect(second.getByRole('slider')).toBeVisible();
    await second.getByRole('button', { name: 'Ảnh trước' }).tap();
    await expect(first).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await first.getByRole('button', { name: 'Đóng', exact: true }).tap();
  };

  await verifyNavigation();
  await studio.signIn(context);
  await page.goto(`/studio/albums/${album.id}`);
  await verifyNavigation();
});

/** Kéo ngang bằng con trỏ, như ngón tay vuốt: Lightbox nghe pointerdown/pointerup. */
async function swipe(page: Page, target: Locator, dx: number): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error('Không thấy vùng ảnh để vuốt');
  const y = box.y + box.height / 2;
  const startX = dx < 0 ? box.x + box.width * 0.8 : box.x + box.width * 0.2;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX + dx / 2, y, { steps: 5 });
  await page.mouse.move(startX + dx, y, { steps: 5 });
  await page.mouse.up();
}

test.describe('khách dùng điện thoại', () => {
  test('chạm được bộ lọc và xem ảnh từ nhiều thư mục ở khung 320px', async ({ page, studio }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const album = await studio.createAlbum();
    const folderName = 'Ảnh hậu trường và khoảnh khắc cùng gia đình';
    const folderResponse = await studio.api.post(`/api/albums/${album.id}/folders`, {
      data: { name: folderName },
    });
    expect(folderResponse.status()).toBe(201);
    const { id: secondFolder } = (await folderResponse.json()) as { id: string };
    await studio.upload(album, ['IMG_0001.jpg', 'IMG_0002.jpg']);
    await studio.upload({ ...album, folderId: secondFolder }, ['IMG_0003.jpg']);
    await studio.action(album, 'send');
    await openAsGuest(page, album, 'Cô dâu');
    await pick(page, 'IMG_0003.jpg');

    const filters = page.getByRole('group', { name: 'Lọc ảnh' });
    const folder = page.getByRole('combobox', { name: 'Thư mục' });
    const sort = page.getByRole('combobox', { name: 'Sắp xếp' });
    for (const filter of await filters.getByRole('button').all()) {
      await expect(filter).toBeInViewport({ ratio: 1 });
    }
    await expect(folder).toBeHidden();
    await expect(sort).toBeInViewport({ ratio: 1 });

    await filters.getByRole('button', { name: /^Chưa chọn/ }).tap();
    await expect(page.getByRole('button', { name: /^Xem ảnh IMG_/ })).toHaveCount(2);
    await filters.getByRole('button', { name: /^Tôi chọn/ }).tap();
    await expect(page.getByRole('button', { name: /^Xem ảnh IMG_/ })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Xem ảnh IMG_0003.jpg' })).toBeVisible();
    await filters.getByRole('button', { name: /^Tất cả/ }).tap();
    await expect(page.getByRole('button', { name: /^Xem ảnh IMG_/ })).toHaveCount(3);

    await sort.tap();
    const sortMenu = page.getByRole('listbox', { name: 'Sắp xếp' });
    await expect(sortMenu.getByRole('option', { selected: true })).toHaveText('Cũ nhất');
    await sortMenu.getByRole('option', { name: 'Mới nhất' }).tap();
    await expect(sort).toHaveText('Mới nhất');
    await sort.tap();
    await sortMenu.getByRole('option', { name: 'Tên A–Z' }).tap();
    await expect(sort).toHaveText('Tên A–Z');
    await expect(sortMenu).toBeHidden();
    const tiles = page.getByRole('button', { name: /^Xem ảnh IMG_/ });
    await expect(tiles.first()).toHaveAttribute('aria-label', 'Xem ảnh IMG_0001.jpg');
    await sort.tap();
    await sortMenu.getByRole('option', { name: 'Tên Z–A' }).tap();
    await expect(sort).toHaveText('Tên Z–A');
    await expect(tiles.first()).toHaveAttribute('aria-label', 'Xem ảnh IMG_0003.jpg');
    await expect(tiles).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test('lưới ảnh vừa màn hình; mở ảnh, vuốt qua ảnh sau, chọn ảnh ngay trong khung xem lớn', async ({ page, studio }) => {
    const album = await studio.sentAlbum();
    await openAsGuest(page, album, 'Cô dâu');
    // Không có thanh cuộn ngang: khách điện thoại không phải kéo trang sang bên.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    await page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const first = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await expect(first).toBeVisible();
    // Nút mũi tên ẩn trên điện thoại: chuyển ảnh bằng vuốt.
    await expect(first.getByRole('button', { name: 'Ảnh sau' })).toBeHidden();

    await page.evaluate(() => {
      document.body.dataset.viewerSlides = '';
      document.addEventListener('animationstart', (event) => {
        if (event.target instanceof HTMLElement && event.target.dataset.viewerSlideIn) {
          document.body.dataset.viewerSlides += event.target.dataset.viewerSlideIn + ',';
        }
      });
    });
    await swipe(page, first.getByRole('img', { name: 'IMG_0001.jpg' }), -150);
    const second = page.getByRole('dialog', { name: 'Ảnh IMG_0002.jpg' });
    await expect(second).toBeVisible();
    await expect.poll(() => page.locator('body').getAttribute('data-viewer-slides')).toContain('next,');
    await expect(second.locator('[data-viewer-slide-out]')).toHaveCount(0);
    // Vuốt ngắn hơn ngưỡng thì không chuyển ảnh (tránh chuyển nhầm khi chạm).
    await swipe(page, second.getByRole('img', { name: 'IMG_0002.jpg' }), -30);
    await expect(second).toBeVisible();

    await second.getByRole('button', { name: 'Chọn ảnh' }).click();
    await expect(second.getByRole('button', { name: 'Đã chọn' })).toBeVisible();

    await swipe(page, second.getByRole('img', { name: 'IMG_0002.jpg' }), 150);
    await expect(first).toBeVisible();
    await expect.poll(() => page.locator('body').getAttribute('data-viewer-slides')).toContain('prev,');
  });

  test('nút Back của điện thoại đóng ảnh lớn, vẫn ở lại album', async ({ page, studio }) => {
    const album = await studio.sentAlbum();
    await openAsGuest(page, album, 'Cô dâu');
    await page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const first = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await swipe(page, first.getByRole('img', { name: 'IMG_0001.jpg' }), -150);
    await expect(page.getByRole('dialog', { name: 'Ảnh IMG_0002.jpg' })).toBeVisible();

    // Chuyển ảnh thay URL (replace) nên một lần Back là đóng hẳn, không lùi qua từng ảnh đã xem.
    await page.goBack();
    await expect(page.getByRole('dialog', { name: /^Ảnh IMG_/ })).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/a/${album.publicToken}$`));
    await expect(page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' })).toBeVisible();
  });

  test('khoanh vùng góp ý trên ảnh: hoàn tác được, gửi xong studio nhận được cả chữ và nét vẽ', async ({ page, studio }) => {
    const album = await studio.sentAlbum();
    await openAsGuest(page, album, 'Cô dâu');
    await page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const lightbox = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });

    await lightbox.getByRole('button', { name: /^Góp ý/ }).click();
    await lightbox.getByRole('button', { name: 'Vẽ lên ảnh' }).click();
    const canvas = lightbox.getByLabel('Vùng vẽ ghi chú lên ảnh');
    const box = await canvas.boundingBox();
    if (!box) throw new Error('Không thấy vùng vẽ');
    const stroke = async (from: number, to: number) => {
      await page.mouse.move(box.x + box.width * from, box.y + box.height * 0.4);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * to, box.y + box.height * 0.6, { steps: 8 });
      await page.mouse.up();
    };
    // Đang vẽ thì kéo ngang không bị hiểu là vuốt chuyển ảnh.
    await stroke(0.2, 0.8);
    await expect(lightbox).toBeVisible();
    await stroke(0.3, 0.5);
    await expect(lightbox.getByText(/^2\/\d+ nét$/)).toBeVisible();
    await lightbox.getByRole('button', { name: 'Hoàn tác nét vẽ' }).click();
    await expect(lightbox.getByText(/^1\/\d+ nét$/)).toBeVisible();

    await lightbox.getByRole('button', { name: 'Xong vẽ' }).click();
    await lightbox.getByLabel('Nội dung góp ý').fill('Xoá giúp em cái cột điện chỗ này');
    await lightbox.getByRole('button', { name: 'Gửi góp ý' }).click();
    await expect(lightbox.getByText('Xoá giúp em cái cột điện chỗ này')).toBeVisible();

    const load = async () => (await (await studio.api.get(`/api/albums/${album.id}/comments`)).json()) as StudioComment[];
    // Góp ý hiện ngay trên máy khách (optimistic) trước khi server lưu xong: chờ server có rồi mới đọc.
    await expect.poll(async () => (await load()).length).toBe(1);
    const comments = await load();
    expect(comments[0]).toMatchObject({ body: 'Xoá giúp em cái cột điện chỗ này', author: { name: 'Cô dâu' } });
    expect(comments[0]?.drawing).toHaveLength(1);
    // Toạ độ lưu theo tỉ lệ 0..1 của ảnh, để studio xem trên màn hình nào cũng đúng chỗ.
    for (const point of comments[0]?.drawing?.[0] ?? []) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(1);
    }

    await studio.signIn(page.context());
    await page.goto('/studio');
    await page.getByRole('button', { name: 'Thông báo (1 chưa đọc)' }).tap();
    const notifications = page.getByRole('dialog', { name: 'Thông báo' });
    await notifications.getByRole('link', { name: /Góp ý mới nhất ở IMG_0001.jpg/ }).tap();
    const studioViewer = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await expect(studioViewer.getByText('Xoá giúp em cái cột điện chỗ này')).toBeVisible();
    await studioViewer.getByRole('button', { name: 'Trả lời', exact: true }).tap();
    await studioViewer.getByLabel('Trả lời góp ý').fill('Studio sẽ xoá cột điện nhé.');
    const savedReply = page.waitForResponse((response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/comments'));
    await studioViewer.getByRole('button', { name: 'Gửi góp ý' }).tap();
    const reply = (await (await savedReply).json()) as { id: string; photoId: string; replyToId?: string };
    expect(reply.replyToId).toBeTruthy();

    await page.evaluate(() => localStorage.clear());
    await page.context().clearCookies();
    await page.goto(`/a/${album.publicToken}?photo=${reply.photoId}&comment=${reply.id}`);
    if (process.env.VITE_UI_GUIDES_ENABLED === 'true') {
      await page.getByRole('dialog', { name: 'Nhắc tải ảnh về lưu' }).getByRole('button', { name: 'Đã hiểu' }).tap();
    }
    const guestViewer = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await expect(guestViewer.getByRole('heading', { name: 'Góp ý' })).toBeVisible();
    await expect(guestViewer.getByText('Studio sẽ xoá cột điện nhé.')).toBeVisible();
  });
});

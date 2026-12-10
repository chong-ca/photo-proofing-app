import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, fixturePath, openAsGuest, pick, submitPicks, test } from '../support/fixtures.js';

// Toàn bộ vòng đời một album, studio và khách đều thao tác qua giao diện như người dùng thật.
test('studio gửi album → khách chọn, góp ý, chốt → studio sửa, giao → khách so sánh và tải bản sửa', async ({ page, browser }) => {
  const title = `Cưới Mai & Nam ${randomUUID().slice(0, 4)}`;
  let albumId = '';

  try {
    // ---- Studio: đăng ký, tạo album, upload, gửi ----
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto('/studio');
    await expect(page).toHaveURL(/\/studio\/login$/);
    await page.getByRole('link', { name: 'Đăng ký' }).click();
    await page.getByLabel('Tên studio').fill('Ánh Dương Studio');
    await page.getByLabel('Email').fill(`e2e-${randomUUID()}@studio.test`);
    await page.getByLabel(/^Mật khẩu/).fill(`e2e-${randomUUID()}`);
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
    await expect(page.getByText('Chưa có album nào.')).toBeVisible();

    await page.getByRole('link', { name: 'Tạo album đầu tiên' }).click();
    await page.getByLabel(/^Mã album/).fill(`DH-${randomUUID().slice(0, 6)}`);
    await page.getByLabel(/^Tên album/).fill(title);
    await page.getByLabel(/^Số ảnh được chọn/).fill('2');
    await page.getByRole('button', { name: 'Tạo album' }).click();
    await expect(page.getByRole('tab', { name: 'Upload', selected: true })).toBeVisible();
    albumId = /\/studio\/albums\/([^/?]+)/.exec(page.url())?.[1] ?? '';

    await page.locator('input[type=file]').setInputFiles(['IMG_0001.jpg', 'IMG_0002.jpg', 'IMG_0003.jpg'].map(fixturePath));
    await expect(page.getByText('Xong 3/3')).toBeVisible();

    const studioCover = page.locator('main img[draggable="false"]');
    await expect.poll(() => studioCover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Căn ảnh bìa' }).click();
    const editor = page.getByRole('group', { name: 'Kéo để căn ảnh bìa' });
    const arrow = await studioCover.evaluate((img: HTMLImageElement) =>
      img.naturalWidth / img.naturalHeight > img.clientWidth / img.clientHeight ? 'ArrowLeft' : 'ArrowUp',
    );
    await editor.press(arrow);
    await page.getByRole('button', { name: 'Lưu ảnh bìa' }).click();
    await expect(editor).toBeHidden();
    const studioFrame = await studioCover.evaluate((img) => {
      const { left, right, width, height } = img.getBoundingClientRect();
      return { left, right, width, height, position: getComputedStyle(img).objectPosition };
    });
    expect(studioFrame.height).toBe(320);
    expect(studioFrame.position).not.toBe('50% 50%');

    await page.getByRole('button', { name: 'Gửi cho khách' }).click();
    await page.getByRole('dialog', { name: 'Gửi album cho khách?' }).getByRole('button', { name: 'Gửi cho khách' }).click();
    await expect(page.getByText('Đã gửi', { exact: true })).toBeVisible();
    const { publicToken } = (await (await page.request.get(`/api/albums/${albumId}`)).json()) as { publicToken: string };

    // ---- Khách (thiết bị khác): khai tên, chọn 2 ảnh, góp ý, chốt ----
    const guestContext = await browser.newContext({ viewport: page.viewportSize() });
    const guest = await guestContext.newPage();
    await openAsGuest(guest, { id: albumId, publicToken, folderId: '', title }, 'Cô dâu');
    await expect(guest.getByRole('heading', { name: title })).toBeVisible();
    const cover = guest.locator('header img[draggable="false"]');
    await expect(guest.locator('header img')).toHaveCount(1);
    await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    const guestFrame = await cover.evaluate((img) => {
      const { left, right, width, height } = img.getBoundingClientRect();
      return { left, right, width, height, position: getComputedStyle(img).objectPosition };
    });
    expect(guestFrame).toEqual(studioFrame);
    const galleryEdges = await guest.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).evaluate((tile) => {
      const { left, right } = tile.closest('ul')!.getBoundingClientRect();
      return { left, right };
    });
    expect(galleryEdges).toEqual({ left: guestFrame.left, right: guestFrame.right });
    expect(await guest.getByRole('group', { name: 'Lọc ảnh' }).evaluate((filters) => filters.getBoundingClientRect().left)).toBe(guestFrame.left);
    expect(await guest.getByRole('combobox', { name: 'Sắp xếp' }).evaluate((sort) => sort.getBoundingClientRect().right)).toBe(guestFrame.right);
    await pick(guest, 'IMG_0001.jpg');
    await pick(guest, 'IMG_0003.jpg');

    await guest.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const lightbox = guest.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await lightbox.getByRole('button', { name: /^Góp ý/ }).click();
    await lightbox.getByLabel('Nội dung góp ý').fill('Làm sáng da giúp em');
    await lightbox.getByRole('button', { name: 'Gửi góp ý' }).click();
    await expect(lightbox.getByText('Làm sáng da giúp em')).toBeVisible();
    await guest.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();
    await submitPicks(guest);

    // ---- Studio: thấy album đã chốt, trả lời góp ý, export, sửa ảnh, giao ----
    await page.goto('/studio');
    await page.getByRole('button', { name: 'Thông báo (2 chưa đọc)' }).click();
    const notifications = page.getByRole('dialog', { name: 'Thông báo' });
    await notifications.getByRole('link', { name: /Khách đã chốt 2 ảnh/ }).click();
    await expect(page.getByRole('button', { name: 'Khách chọn 2', pressed: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Xem ảnh IMG_0002.jpg' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Thông báo (1 chưa đọc)' }).click();
    await notifications.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }).click();
    await expect(notifications.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' })).toBeHidden();
    await page.reload();
    await page.getByRole('button', { name: 'Thông báo', exact: true }).click();
    await expect(notifications.getByText('Khách đã chốt 2 ảnh')).toBeVisible();
    await expect(notifications.getByText('Chưa đọc', { exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(notifications).toBeHidden();

    await page.goto('/studio');
    await page.getByRole('tab', { name: /^Khách đã chốt/ }).click();
    await expect(page.getByRole('list', { name: 'Danh sách album' }).getByText(title)).toBeVisible();
    await page.getByRole('list', { name: 'Danh sách album' }).getByText(title).click();
    await expect(page.getByText('Người chọn: Cô dâu')).toBeVisible();

    await page.getByRole('button', { name: 'Xuất danh sách' }).click();
    const exportDialog = page.getByRole('dialog', { name: 'Xuất danh sách ảnh' });
    await expect(exportDialog.getByLabel('Chuỗi lọc Lightroom')).toHaveValue('IMG_0001, IMG_0003');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const viewer = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await expect(viewer.getByText('Làm sáng da giúp em')).toBeVisible();
    await viewer.getByLabel('Trả lời góp ý').fill('Dạ studio chỉnh sáng da ạ');
    await viewer.getByRole('button', { name: 'Gửi góp ý' }).click();
    await expect(viewer.getByText('Dạ studio chỉnh sáng da ạ')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Bắt đầu chỉnh sửa' }).click();
    await page.getByRole('dialog', { name: 'Chuyển sang khâu chỉnh sửa?' }).getByRole('button', { name: 'Bắt đầu chỉnh sửa' }).click();
    await expect(page.getByRole('button', { name: 'Đánh dấu đã giao' })).toBeVisible();

    // Hậu tố -FINAL vẫn tự ghép, file đổi tên được gợi ý ảnh gốc qua thumbnail.
    await page.getByRole('tab', { name: 'Upload' }).click();
    await page.getByRole('radio', { name: 'Bản chỉnh sửa' }).click();
    const renamedEdit = await page.evaluate(async (image) => {
      const original = new Image();
      original.src = `data:image/jpeg;base64,${image}`;
      await original.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = Math.round(original.naturalHeight * (canvas.width / original.naturalWidth));
      const ctx = canvas.getContext('2d')!;
      ctx.filter = 'brightness(1.12)';
      ctx.drawImage(original, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.8).split(',')[1]!;
    }, readFileSync(fixturePath('IMG_0003.jpg')).toString('base64'));
    await page.locator('input[type=file]').setInputFiles([
      { name: 'img_0001-FINAL.png', mimeType: 'image/png', buffer: readFileSync(fixturePath('img_0001.png')) },
      { name: 'KHONG_KHOP.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(renamedEdit, 'base64') },
    ]);
    await expect(page.getByText('Xong 1/2 · 1 chờ ghép')).toBeVisible();
    await expect(page.getByText(/1 bản sửa/)).toBeVisible();
    await page.getByRole('button', { name: 'Chọn ảnh gốc cho KHONG_KHOP.jpg' }).click();
    const match = page.getByRole('dialog', { name: 'Chọn ảnh gốc để ghép' });
    const original = match.getByRole('button', { name: /Gợi ý IMG_0003\.jpg/ });
    await expect(match.getByRole('list').getByRole('button').first()).toHaveAccessibleName(/Gợi ý IMG_0003\.jpg/);
    await expect(original.locator('img')).toBeVisible();
    await expect(original).toHaveAttribute('aria-pressed', 'false');
    await expect(match.getByRole('button', { name: 'Ghép và tải lên' })).toBeDisabled();
    await original.click();
    await match.getByRole('button', { name: 'Ghép và tải lên' }).click();
    await expect(page.getByText('Xong 2/2')).toBeVisible();

    await page.getByRole('tab', { name: 'Ảnh', exact: true }).click();
    const uploadEdit = page.getByRole('button', { name: 'Tải bản chỉnh sửa cho IMG_0001.jpg' });
    const tile = page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' });
    await expect(uploadEdit).toHaveCSS('opacity', '0');
    await expect(uploadEdit).toHaveCSS('translate', '0px 6px');
    await tile.hover();
    await expect(uploadEdit).toHaveCSS('opacity', '1');
    await expect(uploadEdit).toHaveCSS('translate', '0px');
    await expect(tile.locator('img')).toHaveCSS('scale', 'none');
    await page.getByRole('tab', { name: 'Ảnh', exact: true }).hover();
    await expect(uploadEdit).toHaveCSS('opacity', '0');
    await tile.hover();
    await uploadEdit.click();
    const singleUpload = page.getByRole('dialog', { name: 'Tải bản chỉnh sửa' });
    await singleUpload.getByLabel('Chọn file bản sửa').setInputFiles(fixturePath('KHONG_KHOP.jpg'));
    await expect(singleUpload.getByText('Xong')).toBeVisible();
    await singleUpload.getByRole('button', { name: 'Đóng' }).click();

    await page.getByRole('button', { name: 'Đánh dấu đã giao' }).click();
    await page.getByRole('dialog', { name: 'Giao ảnh chỉnh sửa cho khách?' }).getByRole('button', { name: 'Đánh dấu đã giao' }).click();
    await expect(page.getByText('Đã giao', { exact: true })).toBeVisible();

    // ---- Khách: thấy đã giao, so sánh trước/sau, đọc trả lời, tải zip bản sửa ----
    await guest.reload();
    await expect(guest.getByText(/đã giao ảnh chỉnh sửa/)).toBeVisible();
    await expect(guest.getByText('Đã sửa', { exact: true })).toHaveCount(2);
    await guest.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const delivered = guest.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await expect(delivered.getByRole('slider')).toBeVisible();
    await delivered.getByRole('button', { name: /^Góp ý/ }).click();
    await expect(delivered.getByText('Dạ studio chỉnh sáng da ạ')).toBeVisible();
    await guest.keyboard.press('Escape');

    await guest.getByRole('button', { name: /Tải ảnh/ }).click();
    const downloadPromise = guest.waitForEvent('download');
    await guest.getByRole('dialog', { name: 'Tải ảnh về máy' }).getByRole('link', { name: /Ảnh đã chỉnh sửa/ }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/chinh-sua\.zip$/);
    const zip = readFileSync(await download.path());
    // Cả hai bản sửa trùng tên đều có trong zip.
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(zip.toString('latin1')).toContain('KHONG_KHOP.jpg');
    expect(zip.toString('latin1')).toMatch(/KHONG_KHOP[^.]+\.jpg/);
    await guestContext.close();
  } finally {
    if (albumId) await page.request.delete(`/api/albums/${albumId}`);
  }
});

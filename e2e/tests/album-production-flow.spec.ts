import { readFileSync } from 'node:fs';
import { devices } from '@playwright/test';
import { expect, fixturePath, pick, submitPicks, test } from '../support/fixtures.js';

test('tạo album theo mẫu, yêu cầu thêm ảnh, xử lý góp ý và tải ảnh đã giao', async ({
  page, context, browser, studio,
}) => {
  test.setTimeout(90_000);
  await studio.signIn(context);
  await page.goto('/studio/settings');
  const packages = page.getByRole('region', { name: 'Gói chụp của studio' });
  await packages.getByRole('button', { name: 'Tạo gói chụp' }).click();

  const packageForm = page.getByRole('dialog', { name: 'Tạo gói chụp' });
  await packageForm.getByLabel('Tên gói').fill('Gói kỷ niệm');
  await packageForm.getByLabel('Số ảnh trong gói').fill('2');
  await packageForm.getByLabel('Số ngày chọn ảnh').fill('7');
  await expect(packageForm.getByLabel('Lời chào của studio')).toHaveCount(0);
  await expect(packageForm.getByLabel('Thư mục ảnh')).toBeHidden();
  await packageForm.getByRole('button', { name: 'Lưu gói' }).click();

  await packages.getByRole('button', { name: 'Sửa gói Gói kỷ niệm' }).click();
  const editPackage = page.getByRole('dialog', { name: 'Sửa gói chụp' });
  await editPackage.getByLabel('Số ảnh trong gói').fill('1');
  await editPackage.getByRole('button', { name: 'Lưu gói' }).click();
  await expect(editPackage).toBeHidden();

  await page.goto('/studio/albums/new');
  const albumTitle = page.getByLabel(/^Tên album/);
  await expect(albumTitle).toBeFocused();
  await expect(page.getByLabel('Lời chào của studio')).toHaveCount(0);
  await expect(page.getByLabel('Thư mục ảnh')).toBeHidden();
  await page.getByRole('button', { name: 'Chọn gói chụp' }).click();
  const picker = page.getByRole('dialog', { name: 'Chọn gói chụp' });
  await expect(picker.getByRole('link', { name: 'Quản lý gói chụp' })).toHaveAttribute('href', '/studio/settings');
  await picker.getByRole('button', { name: 'Dùng gói Gói kỷ niệm' }).click();
  await expect(page.getByLabel('Số ảnh được chọn')).toHaveValue('1');
  await expect(albumTitle).toBeFocused();
  await albumTitle.fill('Kỷ niệm ngày cưới');

  const created = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/api/albums' && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Tạo album', exact: true }).click();
  const response = await created;
  expect(response.status(), await response.text()).toBe(201);
  const album = (await response.json()) as {
    id: string;
    publicToken: string;
    folders: { name: string }[];
    selectionDeadline: string | null;
  };
  studio.albumIds.push(album.id);
  const legacyWelcome = 'Chúc hai bạn có buổi chọn ảnh thật vui!';
  const savedWelcome = await studio.api.patch(`/api/albums/${album.id}`, { data: { welcomeMessage: legacyWelcome } });
  expect(savedWelcome.ok()).toBe(true);
  expect(album.folders.map((folder) => folder.name)).toEqual(['Ảnh']);
  expect(album.selectionDeadline).toMatch(/T16:59:59\.999Z$/);
  await expect(page.getByRole('tab', { name: 'Upload', selected: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Thư mục' })).toBeHidden();
  await page.locator('input[type=file]').setInputFiles(['IMG_0001.jpg', 'IMG_0002.jpg'].map(fixturePath));
  await expect(page.getByText('Xong 2/2')).toBeVisible();
  await page.getByRole('button', { name: 'Gửi cho khách' }).click();
  await page.getByRole('dialog', { name: 'Gửi album cho khách?' }).getByRole('button', { name: 'Gửi cho khách' }).click();
  await expect(page.getByText('Đã gửi', { exact: true })).toBeVisible();

  const phone = await browser.newContext({ ...devices['Pixel 7'], locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
  try {
    let guest = await phone.newPage();
    const publicPath = `/api/public/a/${album.publicToken}`;
    await guest.goto(`/a/${album.publicToken}`);
    await expect(guest.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' })).toBeVisible();
    await expect(guest.getByRole('dialog')).toHaveCount(0);
    await expect(guest.getByText(legacyWelcome)).toHaveCount(0);
    await guest.getByRole('button', { name: 'Chọn IMG_0001.jpg', exact: true }).click();
    const nameDialog = guest.getByRole('dialog', { name: 'Bạn là ai trong nhà?' });
    await nameDialog.getByLabel('Tên của bạn').fill('Cô dâu');
    const firstPick = guest.waitForResponse((response) =>
      new URL(response.url()).pathname.startsWith(`${publicPath}/picks/`) && response.request().method() === 'PUT',
    );
    await nameDialog.getByRole('button', { name: 'Tiếp tục' }).click();
    expect((await firstPick).ok()).toBe(true);
    await expect(guest.getByRole('button', { name: 'Bỏ chọn IMG_0001.jpg', exact: true })).toBeVisible();

    await guest.reload();
    await expect(guest.locator('header').getByText('Cô dâu', { exact: true })).toBeVisible();
    await expect(guest.getByRole('dialog')).toHaveCount(0);
    await guest.close();
    guest = await phone.newPage();
    await guest.goto(`/a/${album.publicToken}`);
    await expect(guest.locator('header').getByText('Cô dâu', { exact: true })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Bỏ chọn IMG_0001.jpg', exact: true })).toBeVisible();
    await expect(guest.getByRole('dialog')).toHaveCount(0);
    await pick(guest, 'IMG_0002.jpg');
    const pendingMessage = guest.getByText('Đã yêu cầu thêm 1 ảnh. Đang chờ studio phản hồi.');
    await guest.getByRole('button', { name: 'Yêu cầu thêm 1 ảnh' }).click();
    await expect(pendingMessage).toBeVisible();
    await guest.getByRole('button', { name: /^Đã chọn 2\/1 ảnh/ }).hover();
    await expect(guest.getByText('Bạn đã chọn 2 ảnh', { exact: true })).toHaveCount(0);

    await page.reload();
    const requestPanel = page.getByRole('region', { name: 'Yêu cầu thêm ảnh' });
    await requestPanel.getByRole('button', { name: 'Từ chối', exact: true }).click();
    await expect(requestPanel.getByText('Đã từ chối yêu cầu.')).toBeVisible();
    await requestPanel.getByRole('button', { name: 'Ẩn kết quả yêu cầu' }).click();
    await expect(requestPanel).toBeHidden();
    await guest.reload();
    const declinedNotice = guest.getByRole('status').filter({ hasText: 'Studio đã từ chối.' });
    await expect(declinedNotice).toHaveText('Studio đã từ chối. Gửi lại yêu cầu');
    await declinedNotice.getByRole('button', { name: 'Gửi lại yêu cầu' }).click();
    await expect(pendingMessage).toBeVisible();
    await page.reload();
    await requestPanel.getByRole('button', { name: 'Chấp nhận', exact: true }).click();
    await expect(requestPanel.getByText('Đã chấp nhận và tăng số ảnh trong gói.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: /Kỷ niệm ngày cưới/, level: 1 })).toBeVisible();
    await expect(requestPanel).toBeHidden();
    await expect.poll(async () => {
      const data = (await (await guest.request.get(publicPath)).json()) as { quota: number };
      return data.quota;
    }).toBe(2);
    await guest.reload();
    const quotaCounter = guest.getByRole('button', { name: /^Đã chọn 2\/2 ảnh/ });
    await quotaCounter.hover();
    await expect(guest.getByText('Bạn đã chọn 2 ảnh', { exact: true })).toBeVisible();
    await expect(guest.getByText(/Studio đã thêm/)).toHaveCount(0);
    await expect(guest.getByRole('progressbar', { name: 'Số ảnh đã chọn so với giới hạn' })).toHaveCount(0);

    await guest.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const guestPhoto = guest.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await guestPhoto.getByRole('button', { name: /^Góp ý/ }).click();
    await guestPhoto.getByLabel('Nội dung góp ý').fill('Làm sáng da giúp em');
    await guestPhoto.getByRole('button', { name: 'Gửi góp ý' }).click();
    await expect(guestPhoto.getByText('Làm sáng da giúp em')).toBeVisible();
    await guestPhoto.getByRole('button', { name: 'Đóng', exact: true }).click();
    await submitPicks(guest);

    await page.reload();
    await page.getByRole('tab', { name: 'Ảnh', exact: true }).click();
    await page.getByRole('button', { name: /Cần xử lý/ }).click();
    await page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const studioPhoto = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await expect(studioPhoto.getByText('Làm sáng da giúp em')).toBeVisible();
    await studioPhoto.getByRole('button', { name: 'Đánh dấu đã xử lý' }).click();
    await expect(studioPhoto.getByRole('button', { name: 'Mở lại', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Bắt đầu chỉnh sửa' }).click();
    await page.getByRole('dialog', { name: 'Chuyển sang khâu chỉnh sửa?' })
      .getByRole('button', { name: 'Bắt đầu chỉnh sửa' }).click();
    await expect(page.getByRole('region', { name: 'Duyệt bản chỉnh' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Upload' }).click();
    await page.getByRole('radio', { name: 'Bản chỉnh sửa' }).click();
    await page.locator('input[type=file]').setInputFiles(['img_0001.png', 'IMG_0002.jpg'].map(fixturePath));
    await expect(page.getByText('Xong 2/2')).toBeVisible();
    expect((await guest.request.get(`${publicPath}/download?size=edited`)).status()).toBe(409);
    await guest.reload();
    await expect(guest.getByRole('button', { name: 'Xem bản chỉnh', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Đánh dấu đã giao' }).click();
    await page.getByRole('dialog', { name: 'Giao ảnh chỉnh sửa cho khách?' })
      .getByRole('button', { name: 'Đánh dấu đã giao' }).click();
    await expect(page.getByText('Đã giao', { exact: true })).toBeVisible();

    await guest.reload();
    await guest.getByRole('button', { name: /Tải ảnh/ }).click();
    const downloaded = guest.waitForEvent('download');
    await guest.getByRole('dialog', { name: 'Tải ảnh về máy' }).getByRole('link', { name: /Ảnh đã chỉnh sửa/ }).click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toMatch(/chinh-sua\.zip$/);
    const zip = readFileSync(await file.path());
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(zip.toString('latin1')).toContain('img_0001');
    expect(zip.toString('latin1')).toContain('IMG_0002');
  } finally {
    await phone.close();
  }
});

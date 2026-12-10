import { readFileSync } from 'node:fs';
import { devices } from '@playwright/test';
import { expect, fixturePath, pick, submitPicks, test } from '../support/fixtures.js';

test('tạo album theo mẫu, mua thêm ảnh, xử lý góp ý, duyệt lại và tải ảnh đã giao', async ({
  page, context, browser, studio,
}) => {
  test.setTimeout(90_000);
  await studio.signIn(context);
  await page.goto('/studio');
  await page.getByRole('link', { name: 'Tạo album đầu tiên' }).click();
  await page.getByRole('button', { name: 'Mẫu album', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo mẫu', exact: true }).click();

  const templateForm = page.getByRole('dialog', { name: 'Tạo mẫu album' });
  await templateForm.getByLabel('Tên mẫu').fill('Gói kỷ niệm');
  await templateForm.getByLabel('Số ảnh trong gói').fill('1');
  await templateForm.getByLabel('Số ngày chọn ảnh').fill('7');
  await templateForm.getByLabel('Lời chào của studio').fill('Chúc hai bạn có buổi chọn ảnh thật vui!');
  await templateForm.getByLabel('Thư mục ảnh').fill('Ảnh chính\nHậu trường');
  await templateForm.getByRole('button', { name: 'Lưu mẫu' }).click();
  await page.getByRole('button', { name: 'Dùng mẫu Gói kỷ niệm' }).click();
  await expect(page.getByLabel('Số ảnh được chọn')).toHaveValue('1');
  await page.getByLabel(/^Tên album/).fill('Kỷ niệm ngày cưới');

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
  expect(album.folders.map((folder) => folder.name)).toEqual(['Ảnh chính', 'Hậu trường']);
  expect(album.selectionDeadline).toMatch(/T16:59:59\.999Z$/);
  await expect(page.getByRole('tab', { name: 'Upload', selected: true })).toBeVisible();
  await page.locator('input[type=file]').setInputFiles(['IMG_0001.jpg', 'IMG_0002.jpg'].map(fixturePath));
  await expect(page.getByText('Xong 2/2')).toBeVisible();
  await page.getByRole('button', { name: 'Gửi cho khách' }).click();
  await page.getByRole('dialog', { name: 'Gửi album cho khách?' }).getByRole('button', { name: 'Gửi cho khách' }).click();
  await expect(page.getByText('Đã gửi', { exact: true })).toBeVisible();

  const phone = await browser.newContext({ ...devices['Pixel 7'], locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
  try {
    const guest = await phone.newPage();
    const publicPath = `/api/public/a/${album.publicToken}`;
    await guest.goto(`/a/${album.publicToken}`);
    const welcome = guest.getByRole('dialog', { name: /Chào mừng/ });
    await expect(welcome.getByText('Chúc hai bạn có buổi chọn ảnh thật vui!')).toBeVisible();
    await welcome.getByLabel('Tên của bạn').fill('Cô dâu');
    await welcome.getByRole('button', { name: 'Bắt đầu chọn ảnh' }).click();
    await pick(guest, 'IMG_0001.jpg');
    await pick(guest, 'IMG_0002.jpg');
    await guest.getByRole('button', { name: 'Yêu cầu thêm 1 ảnh' }).click();

    await page.reload();
    await page.getByLabel('Tổng tiền báo khách (₫)').fill('150000');
    await page.getByRole('button', { name: 'Gửi báo giá' }).click();
    await expect(page.getByRole('button', { name: 'Cập nhật báo giá' })).toBeVisible();
    await page.getByRole('button', { name: 'Xác nhận mua thêm' }).click();
    await page.getByRole('button', { name: 'Tăng số ảnh trong gói' }).click();
    await expect.poll(async () => {
      const data = (await (await guest.request.get(publicPath)).json()) as { quota: number };
      return data.quota;
    }).toBe(2);
    await guest.reload();

    await guest.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const guestPhoto = guest.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await guestPhoto.getByRole('button', { name: /^Góp ý/ }).click();
    await guestPhoto.getByLabel('Nội dung góp ý').fill('Làm sáng da giúp em');
    await guestPhoto.getByRole('button', { name: 'Gửi góp ý' }).click();
    await expect(guestPhoto.getByText('Làm sáng da giúp em')).toBeVisible();
    await guestPhoto.getByRole('button', { name: 'Đóng', exact: true }).click();
    await submitPicks(guest);

    await page.reload();
    await page.getByRole('tab', { name: /^Ảnh \(/ }).click();
    await page.getByRole('button', { name: /Còn góp ý cần xử lý/ }).click();
    await page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
    const studioPhoto = page.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    await expect(studioPhoto.getByText('Làm sáng da giúp em')).toBeVisible();
    await studioPhoto.getByRole('button', { name: 'Đánh dấu đã xử lý' }).click();
    await expect(studioPhoto.getByRole('button', { name: 'Mở lại', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Bắt đầu chỉnh sửa' }).click();
    await page.getByRole('dialog', { name: 'Chuyển sang khâu chỉnh sửa?' })
      .getByRole('button', { name: 'Bắt đầu chỉnh sửa' }).click();
    const reviewSetting = page.getByRole('checkbox', { name: 'Yêu cầu khách duyệt trước khi giao' });
    await reviewSetting.click();
    await expect(reviewSetting).toBeChecked();
    await page.getByRole('tab', { name: 'Upload' }).click();
    await page.getByRole('radio', { name: 'Bản chỉnh sửa' }).click();
    await page.locator('input[type=file]').setInputFiles(['img_0001.png', 'IMG_0002.jpg'].map(fixturePath));
    await expect(page.getByText('Xong 2/2')).toBeVisible();
    await page.getByRole('button', { name: 'Gửi duyệt (2)' }).click();
    await expect(page.getByText('Đã gửi bản chỉnh để khách duyệt qua link album')).toBeVisible();

    await guest.reload();
    await guest.getByRole('button', { name: 'Xem bản chỉnh', exact: true }).click();
    await guestPhoto.getByRole('button', { name: 'Cần chỉnh thêm' }).click();
    const changes = guest.getByRole('dialog', { name: 'Yêu cầu chỉnh thêm' });
    await changes.getByLabel('Chi tiết cần chỉnh').fill('Tăng sáng thêm một chút');
    await changes.getByRole('button', { name: 'Gửi yêu cầu chỉnh thêm' }).click();
    await expect(changes).toBeHidden();
    await guestPhoto.getByRole('button', { name: 'Đóng', exact: true }).click();
    await guest.getByRole('button', { name: 'Xem ảnh IMG_0002.jpg' }).click();
    const secondPhoto = guest.getByRole('dialog', { name: 'Ảnh IMG_0002.jpg' });
    await secondPhoto.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await expect(secondPhoto.getByText('Đã duyệt', { exact: true })).toBeVisible();
    await secondPhoto.getByRole('button', { name: 'Đóng', exact: true }).click();
    expect((await guest.request.get(`${publicPath}/download?size=edited`)).status()).toBe(409);

    await page.reload();
    await page.getByText('Tiến độ theo ảnh', { exact: true }).click();
    await expect(page.getByText('Tăng sáng thêm một chút')).toBeVisible();
    await page.getByRole('radio', { name: 'Bản chỉnh sửa' }).click();
    await page.locator('input[type=file]').setInputFiles(fixturePath('img_0001.png'));
    await expect(page.getByText('Xong 1/1')).toBeVisible();
    await page.getByRole('button', { name: 'Gửi duyệt (1)' }).click();
    await expect(page.getByText('Đã gửi bản chỉnh để khách duyệt qua link album')).toBeVisible();

    await guest.reload();
    await guest.getByRole('button', { name: 'Xem bản chỉnh', exact: true }).click();
    await guestPhoto.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await expect(guestPhoto.getByText('Đã duyệt', { exact: true })).toBeVisible();
    await guestPhoto.getByRole('button', { name: 'Đóng', exact: true }).click();

    await page.reload();
    await expect(page.getByText('2/2 bản chỉnh đã được khách duyệt')).toBeVisible();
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

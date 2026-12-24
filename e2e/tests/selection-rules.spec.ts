import type { Route } from '@playwright/test';
import { expect, openAsGuest, pick, pickButton, submitPicks, test, unpick } from '../support/fixtures.js';

test('khách chia sẻ link chỉ xem cho bạn bè từ trang album', async ({ page, request, studio }) => {
  const pin = '2468';
  const album = await studio.sentAlbum({ pin });
  const proofingApi = `/api/public/a/${album.publicToken}`;
  expect((await page.request.post(`${proofingApi}/unlock`, { data: { pin } })).status()).toBe(204);
  await openAsGuest(page, album, 'Cô dâu');
  await pick(page, 'IMG_0001.jpg');

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Chia sẻ', exact: true }).click();
  const share = page.getByRole('dialog', { name: 'Chia sẻ album' });
  const link = share.getByLabel('Link chia sẻ');
  await expect(link).toHaveValue(`${new URL(page.url()).origin}/a/${album.publicToken}`);
  await share.getByRole('checkbox', { name: 'Chỉ xem ảnh' }).check();
  const viewOnlyUrl = await link.inputValue();
  const viewOnlyPath = new URL(viewOnlyUrl).pathname;
  expect(viewOnlyPath).not.toBe(`/a/${album.publicToken}`);
  await share.getByRole('button', { name: 'Sao chép link' }).click();
  await expect(page.getByText('Đã sao chép link album.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(viewOnlyUrl);

  const viewOnlyApi = `/api/public${viewOnlyPath}`;
  expect((await request.get(viewOnlyApi)).status()).toBe(401);
  expect((await request.post(`${viewOnlyApi}/unlock`, { data: { pin } })).status()).toBe(204);
  expect((await request.get(viewOnlyApi)).ok()).toBe(true);
  const { photos } = (await (await page.request.get(proofingApi)).json()) as { photos: { id: string }[] };
  const photoId = photos[0]?.id;

  await page.goto(viewOnlyPath);
  await expect(page.getByText('Link này chỉ dùng để xem ảnh.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Bỏ chọn|Chọn |Chốt)/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Chia sẻ', exact: true }).click();
  await expect(link).toHaveValue(viewOnlyUrl);
  await expect(share.getByRole('checkbox')).toHaveCount(0);
  await expect(share.getByRole('button', { name: 'Đóng', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(share).toBeHidden();
  await page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }).click();
  await expect(page.getByRole('button', { name: /^(Chọn ảnh|Góp ý)/ })).toHaveCount(0);

  expect((await page.request.post(`${viewOnlyApi}/choosers`, { data: { displayName: 'Bạn bè' } })).status()).toBe(403);
  expect((await page.request.put(`${viewOnlyApi}/picks/${photoId}`)).status()).toBe(403);
  expect((await page.request.delete(`${viewOnlyApi}/picks/${photoId}`)).status()).toBe(403);
  expect((await page.request.post(`${viewOnlyApi}/submit`)).status()).toBe(403);
  expect((await page.request.get(`${viewOnlyApi}/photos/${photoId}/download`)).status()).toBe(403);
  const proofing = await page.request.get(proofingApi);
  expect(await proofing.json()).toMatchObject({ pickedCount: 1, selectionOpen: true });
});

test.describe('PIN', () => {
  test('sai PIN bị báo lỗi và chưa thấy ảnh; đúng PIN thì vào được album', async ({ page, studio }) => {
    const album = await studio.sentAlbum({ title: 'Album có PIN', pin: '2468' });
    await page.goto(`/a/${album.publicToken}`);

    const pin = page.getByLabel('Mã PIN');
    await pin.fill('0000');
    await page.getByRole('button', { name: 'Mở album' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Xem ảnh/ })).toHaveCount(0);

    await pin.fill('2468');
    await page.getByRole('button', { name: 'Mở album' }).click();
    if (process.env.VITE_UI_GUIDES_ENABLED === 'true') {
      await page.getByRole('dialog', { name: 'Nhắc tải ảnh về lưu' }).getByRole('button', { name: 'Đã hiểu' }).click();
      await page.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
    }
    await expect(page.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Cookie truy cập được nhớ: tải lại không phải nhập PIN nữa.
    await page.reload();
    await expect(page.getByLabel('Mã PIN')).toHaveCount(0);
  });

  test('PIN chỉ nhận chữ số: gõ chữ bị lọc, chưa đủ 4 số thì không bấm được', async ({ page, studio }) => {
    const album = await studio.sentAlbum({ pin: '2468' });
    await page.goto(`/a/${album.publicToken}`);
    const pin = page.getByLabel('Mã PIN');
    await pin.pressSequentially('2a4b');
    await expect(pin).toHaveValue('24');
    await expect(page.getByRole('button', { name: 'Mở album' })).toBeDisabled();
  });
});

test.describe('quota', () => {
  test('chọn vượt quota được nhưng chưa chốt được; bỏ bớt về đúng gói thì chốt được', async ({ page, studio }) => {
    const album = await studio.sentAlbum({ quota: 2 });
    await openAsGuest(page, album, 'Cô dâu');
    await pick(page, 'IMG_0001.jpg');
    await pick(page, 'IMG_0002.jpg');
    await pick(page, 'IMG_0003.jpg');

    // Server lưu cả 3 ảnh, không chỉ giao diện.
    const view = (await (await page.request.get(`/api/public/a/${album.publicToken}`)).json()) as { pickedCount: number };
    expect(view.pickedCount).toBe(3);
    await expect(page.getByText('Vượt 1 ảnh')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Chốt danh sách' })).toBeDisabled();

    await unpick(page, 'IMG_0001.jpg');
    await expect(page.getByText('Vượt 1 ảnh')).toBeHidden();
    await submitPicks(page);
  });
});

test.describe('chốt và mở lại', () => {
  test('chốt xong bị khoá; studio bấm Mở lại thì khách đổi được lựa chọn và chốt lại', async ({ page, browser, studio }) => {
    const album = await studio.sentAlbum({ title: 'Album mở lại', quota: 2 });
    await openAsGuest(page, album, 'Cô dâu');
    await pick(page, 'IMG_0001.jpg');
    await submitPicks(page);
    await expect(pickButton(page, 'IMG_0001.jpg')).toBeDisabled();
    await expect(pickButton(page, 'IMG_0002.jpg')).toBeHidden();

    const studioContext = await browser.newContext();
    await studio.signIn(studioContext);
    const studioPage = await studioContext.newPage();
    await studioPage.goto(`/studio/albums/${album.id}`);
    await studioPage.getByRole('button', { name: 'Mở lại cho khách chọn' }).click();
    await studioPage.getByRole('dialog', { name: 'Mở lại cho khách chọn?' }).getByRole('button', { name: 'Mở lại cho khách chọn' }).click();
    await expect(studioPage.getByText('Đang chọn', { exact: true })).toBeVisible();
    await studioContext.close();

    await page.reload();
    await expect(page.getByText(/Đã chốt danh sách ảnh/)).toBeHidden();
    await pick(page, 'IMG_0002.jpg');
    await submitPicks(page);
  });
});

test.describe('hạn chọn', () => {
  test('quá hạn chọn: khách không chọn thêm được, thấy thông báo hết hạn, lựa chọn cũ giữ nguyên', async ({ page, studio }) => {
    const inOneHour = new Date(Date.now() + 3_600_000).toISOString();
    const album = await studio.sentAlbum({ selectionDeadline: inOneHour });
    await openAsGuest(page, album, 'Cô dâu');
    await expect(page.getByRole('status').filter({ hasText: /\(hạn / })).toBeVisible();
    await pick(page, 'IMG_0001.jpg');

    // Studio rút hạn về quá khứ trong lúc khách đang mở trang. Giữ lại các lượt poll album để
    // giao diện chắc chắn còn dữ liệu cũ: chỉ server biết đã hết hạn và phải tự chặn lượt chọn.
    const viewUrl = new RegExp(`/api/public/a/${album.publicToken}$`);
    const held: Route[] = [];
    await page.route(viewUrl, (route) => {
      held.push(route);
    });
    await studio.update(album, { selectionDeadline: new Date(Date.now() - 60_000).toISOString() });
    await page.getByRole('button', { name: 'Chọn IMG_0002.jpg', exact: true }).click();
    await expect(page.getByText('Đã quá hạn chọn ảnh').first()).toBeVisible();
    // Lượt chọn bị từ chối thì nút trở lại trạng thái chưa chọn, không giữ dấu tick giả.
    await expect(page.getByRole('button', { name: 'Bỏ chọn IMG_0002.jpg', exact: true })).toHaveCount(0);

    // Thả các lượt poll đang giữ trước; unroute sau sẽ tự thả nốt request nào lọt vào giữa chừng.
    await Promise.all(held.map((r) => r.continue()));
    await page.unroute(viewUrl);
    await page.reload();
    await expect(page.getByText('Đã hết hạn chọn ảnh. Liên hệ studio nếu cần gia hạn.')).toBeVisible();
    await expect(pickButton(page, 'IMG_0002.jpg')).toBeHidden();
    const view = (await (await page.request.get(`/api/public/a/${album.publicToken}`)).json()) as { pickedCount: number };
    expect(view.pickedCount).toBe(1);
  });
});

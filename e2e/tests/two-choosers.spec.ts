import type { Page } from '@playwright/test';
import { expect, openAsGuest, pick, submitPicks, test, unpick, type CreatedAlbum } from '../support/fixtures.js';

// Web poll 15s/lần: chờ quá một chu kỳ poll là đủ để thấy thay đổi của người khác.
const AFTER_POLL = { timeout: 20_000 };

const tile = (page: Page, fileName: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('button', { name: `Xem ảnh ${fileName}` }) });

async function pickedCount(page: Page, album: CreatedAlbum): Promise<number> {
  const res = await page.request.get(`/api/public/a/${album.publicToken}`);
  return ((await res.json()) as { pickedCount: number }).pickedCount;
}

test.describe('hai người chọn trên cùng một album', () => {
  test('thấy lượt chọn của nhau sau khi poll; quota tính chung theo số ảnh khác nhau', async ({ browser, studio }) => {
    const album = await studio.sentAlbum({ quota: 2 });
    const bride = await (await browser.newContext()).newPage();
    const groom = await (await browser.newContext()).newPage();
    await openAsGuest(bride, album, 'Cô dâu');
    await openAsGuest(groom, album, 'Chú rể');

    await pick(bride, 'IMG_0001.jpg');
    await expect(tile(groom, 'IMG_0001.jpg').getByTitle('1 người đã chọn')).toBeVisible(AFTER_POLL);

    // Chọn trùng ảnh người kia đã chọn không tốn thêm slot quota.
    await pick(groom, 'IMG_0001.jpg');
    await pick(groom, 'IMG_0002.jpg');
    expect(await pickedCount(groom, album)).toBe(2);

    // Quota đã đủ do người kia: vẫn chọn thêm được, nhưng cả nhà thấy vượt gói và chưa chốt được.
    await pick(bride, 'IMG_0003.jpg');
    expect(await pickedCount(bride, album)).toBe(3);
    // Tải lại thay vì chờ poll: test này đã có một lần chờ poll ở cuối, chờ thêm sẽ quá giới hạn thời gian của test.
    await groom.reload();
    await expect(groom.getByText('Vượt 1 ảnh')).toBeVisible();
    await expect(groom.getByRole('button', { name: 'Chốt danh sách' })).toBeDisabled();
    await unpick(bride, 'IMG_0003.jpg');
    await groom.reload();
    await expect(groom.getByText('Vượt 1 ảnh')).toBeHidden();

    // Một người chốt là khoá cả album: người kia thấy sau khi poll.
    await submitPicks(groom);
    await expect(bride.getByText(/Đã chốt danh sách ảnh/)).toBeVisible(AFTER_POLL);

    await bride.context().close();
    await groom.context().close();
  });

  test('cùng bấm vào slot quota cuối cùng: cả hai đều được lưu, album vượt gói nên chưa chốt được', async ({ browser, studio }) => {
    const album = await studio.sentAlbum({ quota: 2 });
    const bride = await (await browser.newContext()).newPage();
    const groom = await (await browser.newContext()).newPage();
    await openAsGuest(bride, album, 'Cô dâu');
    await openAsGuest(groom, album, 'Chú rể');
    await pick(bride, 'IMG_0001.jpg');
    await expect(tile(groom, 'IMG_0001.jpg').getByTitle('1 người đã chọn')).toBeVisible(AFTER_POLL);

    await Promise.all([pick(bride, 'IMG_0002.jpg'), pick(groom, 'IMG_0003.jpg')]);

    await expect.poll(() => pickedCount(bride, album)).toBe(3);
    for (const p of [bride, groom]) {
      await p.reload();
      await expect(p.getByText('Vượt 1 ảnh')).toBeVisible();
      await expect(p.getByRole('button', { name: 'Chốt danh sách' })).toBeDisabled();
    }

    await bride.context().close();
    await groom.context().close();
  });
});

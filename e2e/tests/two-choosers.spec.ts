import type { Page } from '@playwright/test';
import { expect, openAsGuest, pick, submitPicks, test, type CreatedAlbum } from '../support/fixtures.js';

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
    await expect(tile(groom, 'IMG_0001.jpg').getByText('Cô dâu')).toBeVisible(AFTER_POLL);

    // Chọn trùng ảnh người kia đã chọn không tốn thêm slot quota.
    await pick(groom, 'IMG_0001.jpg');
    await pick(groom, 'IMG_0002.jpg');
    expect(await pickedCount(groom, album)).toBe(2);

    // Quota đã đủ do người kia: ảnh mới bị chặn (giao diện hoặc server, tuỳ đã poll kịp chưa).
    await bride.getByRole('button', { name: 'Chọn IMG_0003.jpg', exact: true }).click();
    await expect(bride.getByText(/Đã chọn đủ 2 ảnh/).first()).toBeVisible();
    await expect(bride.getByRole('button', { name: 'Chọn IMG_0003.jpg', exact: true })).toBeVisible();
    expect(await pickedCount(bride, album)).toBe(2);

    // Một người chốt là khoá cả album: người kia thấy sau khi poll.
    await submitPicks(groom);
    await expect(bride.getByText(/Đã chốt danh sách ảnh/)).toBeVisible(AFTER_POLL);

    await bride.context().close();
    await groom.context().close();
  });

  test('cùng bấm vào slot quota cuối cùng: đúng một người được, người kia bị báo đủ quota', async ({ browser, studio }) => {
    const album = await studio.sentAlbum({ quota: 2 });
    const bride = await (await browser.newContext()).newPage();
    const groom = await (await browser.newContext()).newPage();
    await openAsGuest(bride, album, 'Cô dâu');
    await openAsGuest(groom, album, 'Chú rể');
    await pick(bride, 'IMG_0001.jpg');
    // Cả hai đều biết còn đúng 1 slot trước khi bấm, để giao diện không tự chặn trước khi gọi server.
    await expect(tile(groom, 'IMG_0001.jpg').getByText('Cô dâu')).toBeVisible(AFTER_POLL);

    await Promise.all([
      bride.getByRole('button', { name: 'Chọn IMG_0002.jpg', exact: true }).click(),
      groom.getByRole('button', { name: 'Chọn IMG_0003.jpg', exact: true }).click(),
    ]);

    await expect.poll(() => pickedCount(bride, album)).toBe(2);
    const rejected = [bride, groom].map((p) => p.getByText(/Đã chọn đủ 2 ảnh/).first());
    await expect(async () => {
      const visible = await Promise.all(rejected.map((r) => r.isVisible()));
      expect(visible.filter(Boolean)).toHaveLength(1);
    }).toPass();

    // Người bị từ chối thấy nút về lại trạng thái chưa chọn (optimistic update được hoàn tác).
    const brideHas2 = await bride.getByRole('button', { name: 'Bỏ chọn IMG_0002.jpg', exact: true }).isVisible();
    const loser = brideHas2 ? groom : bride;
    const loserFile = brideHas2 ? 'IMG_0003.jpg' : 'IMG_0002.jpg';
    await expect(loser.getByRole('button', { name: `Chọn ${loserFile}`, exact: true })).toBeVisible();

    await bride.context().close();
    await groom.context().close();
  });
});

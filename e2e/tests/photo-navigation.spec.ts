import { expect, openAsGuest, test } from '../support/fixtures.js';

const first = 'IMG_0001.jpg';
const second = 'IMG_0002.jpg';

for (const view of ['album khách', 'Studio']) {
  test(`${view}: tải trước ảnh sau và hiện thumbnail khi preview chưa về`, async ({ studio, page, context }) => {
    const album = await studio.sentAlbum();
    const details = await studio.api.get(`/api/albums/${album.id}`);
    expect(details.ok()).toBe(true);
    const { photos } = (await details.json()) as { photos: { fileName: string; previewUrl: string }[] };
    const next = photos.find((photo) => photo.fileName === second);
    if (!next) throw new Error('Thiếu ảnh thứ hai');

    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    await page.route(next.previewUrl, async (route) => {
      await hold;
      await route.continue();
    });

    try {
      if (view === 'Studio') {
        await studio.signIn(context);
        await page.goto(`/studio/albums/${album.id}`);
      } else {
        await openAsGuest(page, album);
      }

      const prefetched = page.waitForRequest(next.previewUrl);
      await page.getByRole('button', { name: `Xem ảnh ${first}` }).click();
      const viewer = page.getByRole('dialog', { name: `Ảnh ${first}` });
      await viewer.evaluate((element) => element.setAttribute('data-navigation-check', ''));
      await prefetched;
      if (view === 'Studio') await viewer.getByRole('button', { name: 'Ảnh sau' }).click();
      else await page.keyboard.press('ArrowRight');

      const active = page.getByRole('dialog', { name: `Ảnh ${second}` });
      await expect(active).toHaveAttribute('data-navigation-check', '');
      const thumbnail = active.getByTestId('preview-placeholder');
      await expect(thumbnail).toBeVisible();
      await expect.poll(() => thumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
      const preview = active.getByRole('img', { name: second });
      await expect(preview).toHaveCSS('opacity', '0');
      release();
      await expect(thumbnail).toHaveCount(0);
      await expect(preview).toHaveCSS('opacity', '1');
    } finally {
      release();
    }
  });
}

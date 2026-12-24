import { readFileSync } from 'node:fs';
import { FINALIZE_ONLY_CONCURRENCY, UPLOAD_CONCURRENCY } from '../../web/src/studio/upload-queue.js';
import { expect, fixturePath, test } from '../support/fixtures.js';

for (const mixed of [false, true]) {
  test(`retry hàng loạt ${mixed ? 'presign + finalize' : 'chỉ finalize'} chạy song song và không tạo ảnh trùng`, async ({ page, context, studio }) => {
    const album = await studio.createAlbum();
    await studio.signIn(context);
    const total = 7;
    const names = Array.from({ length: total }, (_, i) => `retry-${i}.jpg`);
    const needsPut = new Set(mixed ? names.filter((_, i) => i % 2 === 0) : []);
    const originalKeys = new Map<string, string>();
    let retry = false;
    let active = 0;
    let peak = 0;
    let presigns = 0;
    let puts = 0;
    const finalized = new Set<string>();
    page.on('request', (request) => {
      if (request.method() === 'PUT') puts++;
    });
    await page.route(`**/api/albums/${album.id}/uploads`, async (route) => {
      presigns++;
      const { files } = route.request().postDataJSON() as { files: { fileName: string }[] };
      if (!retry && files.some(({ fileName }) => needsPut.has(fileName))) {
        return route.fulfill({ status: 429, json: { message: 'Thử lại sau' } });
      }
      await route.continue();
    });
    await page.route(`**/api/albums/${album.id}/photos`, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const { key, fileName } = route.request().postDataJSON() as { key: string; fileName: string };
      if (!retry) {
        originalKeys.set(fileName, key);
        return route.fulfill({ status: 429, json: { message: 'Thử lại sau' } });
      }
      if (!needsPut.has(fileName)) expect(key).toBe(originalKeys.get(fileName));
      active++;
      peak = Math.max(peak, active);
      try {
        // Giữ request đủ lâu để đo overlap, rồi cho backend finalize thật.
        await new Promise((resolve) => setTimeout(resolve, 250));
        const response = await route.fetch();
        expect(response.ok(), await response.text()).toBe(true);
        await route.fulfill({ response });
        finalized.add(fileName);
      } finally {
        active--;
      }
    });

    await page.goto(`/studio/albums/${album.id}?tab=upload`);
    const buffer = readFileSync(fixturePath('IMG_0001.jpg'));
    await page.locator('input[type=file]').setInputFiles(names.map((name) => ({ name, mimeType: 'image/jpeg', buffer })));
    const button = page.getByRole('button', { name: `Thử lại ${total} ảnh lỗi` });
    await expect(button).toBeVisible();
    expect(originalKeys.size).toBe(total - needsPut.size);
    expect(puts).toBe(total - needsPut.size);
    const initialPresigns = presigns;
    retry = true;
    await button.click();
    await expect(page.getByText(`Xong ${total}/${total}`)).toBeVisible({ timeout: 30_000 });
    if (mixed) {
      expect(peak).toBeGreaterThan(1);
      expect(peak).toBeLessThanOrEqual(UPLOAD_CONCURRENCY);
    } else expect(peak).toBe(FINALIZE_ONLY_CONCURRENCY);
    expect(presigns).toBe(initialPresigns + (mixed ? 1 : 0));
    expect(puts).toBe(total);
    expect(finalized.size).toBe(total);
    const response = await studio.api.get(`/api/albums/${album.id}`);
    expect(response.ok()).toBe(true);
    const detail = await response.json() as { photos: { fileName: string }[] };
    expect(detail.photos.map((photo) => photo.fileName).sort()).toEqual(names.sort());
    await page.getByRole('tab', { name: 'Ảnh', exact: true }).click();
    await page.getByRole('tab', { name: 'Upload' }).click();
    await expect(page.getByText(`Xong ${total}/${total}`)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ẩn ảnh đã xong' })).toHaveCount(0);
    const afterSwitch = await studio.api.get(`/api/albums/${album.id}`);
    expect(afterSwitch.ok()).toBe(true);
    expect((await afterSwitch.json() as { photos: unknown[] }).photos).toHaveLength(total);
  });
}

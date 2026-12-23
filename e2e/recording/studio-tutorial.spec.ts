import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { registerStudio, type Studio } from '../support/fixtures.js';
import { BASE_URL } from '../env.js';

const size = { width: 1920, height: 1080 };
const output = fileURLToPath(new URL('../../work/tutorial/fullhd/', import.meta.url));
const photoDir = join(output, 'photos');
const albumCount = 60;
const quota = 50;
// Ảnh bìa landing ở vị trí 1; dùng ảnh chân dung của cô dâu chú rể để minh hoạ in.
const names = Array.from({ length: albumCount }, (_, i) => `MINH-LAN-${String(i + 1).padStart(3, '0')}.jpg`);
// Rải đều 50 lượt chọn trên toàn bộ album, thay vì chọn một khối đầu album.
const selectedNames = names.filter((_, i) => i % 6 !== 5);
const expectedFilter = selectedNames.map(n => n.replace(/\.jpg$/, '')).join(', ');
const gateName = names[1]!;
const tableName = names[2]!;
const title = 'Cưới Minh & Lan';

const test = base.extend<{ studio: Studio }>({
  studio: async ({ playwright }, use) => {
    const ip = `2001:db8:${randomUUID().slice(0, 4)}:${randomUUID().slice(0, 4)}::1`;
    const api = await playwright.request.newContext({
      baseURL: BASE_URL, extraHTTPHeaders: { 'X-Forwarded-For': ip },
    });
    try {
      const studio = await registerStudio(api, 'Minh Lan Studio');
      try { await use(studio); }
      finally {
        for (const id of studio.albumIds) await api.delete(`/api/albums/${id}`);
      }
    } finally { await api.dispose(); }
  },
});


async function pause(page: Page, ms = 1400) {
  await page.waitForTimeout(ms); // Nhịp đọc dành riêng cho video, không dùng trong E2E thông thường.
}

async function caption(page: Page, stage: string, line: string, ms = 1200) {
  await page.evaluate(({ stage, line }) => {
    sessionStorage.setItem('record-caption', JSON.stringify({ stage, line }));
    window.dispatchEvent(new Event('record-caption'));
  }, { stage, line });
  await pause(page, ms);
}

async function click(page: Page, target: Locator, wait = 1200, fast = false) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error('Không tìm thấy vị trí thao tác');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: fast ? 6 : 16 });
  await pause(page, fast ? 90 : 380);
  await target.click();
  await pause(page, wait);
}

async function fill(page: Page, target: Locator, value: string) {
  await click(page, target, 180);
  await target.fill('');
  await target.pressSequentially(value, { delay: 42 });
  await pause(page, 550);
}

test('Quay video hướng dẫn Tráp Ảnh: studio → khách → studio', async ({ browser, studio }) => {
  await mkdir(output, { recursive: true });
  const assets = await readdir(photoDir);
  expect(assets.filter(name => names.includes(name)).length, 'Cần chuẩn bị đủ 60 ảnh demo trong work/tutorial/fullhd/photos').toBe(albumCount);
  const context = await browser.newContext({
    baseURL: BASE_URL, viewport: size, deviceScaleFactor: 1,
    locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh',
    acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'],
    recordVideo: { dir: join(output, 'raw'), size },
  });
  await studio.signIn(context);
  // Lớp chú thích/cursor chỉ hiện trong browser quay phim, không sửa giao diện sản phẩm.
  await context.addInitScript(() => {
    localStorage.setItem('trap-anh:album:photo-guide-v2-seen', '1');
    const install = () => {
      const root = document.createElement('div');
      root.setAttribute('aria-hidden', 'true');
      root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:system-ui,sans-serif';
      const label = document.createElement('div');
      label.style.cssText = 'position:absolute;bottom:26px;left:28px;max-width:744px;padding:14px 24px 17px;background:rgba(21,26,31,.94);color:white;border-radius:16px;box-shadow:0 6px 29px #0003';
      const eyebrow = document.createElement('div');
      eyebrow.style.cssText = 'font-size:16px;font-weight:700;letter-spacing:.08em;color:#f6cf91;margin-bottom:6px;text-transform:uppercase';
      const body = document.createElement('div');
      body.style.cssText = 'font-size:23px;line-height:1.4;font-weight:550';
      label.append(eyebrow, body);
      const cursor = document.createElement('div');
      cursor.style.cssText = 'position:absolute;width:27px;height:27px;border:2px solid #fff;background:#d9913580;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 0 2px #b66b16;display:none;transition:width .12s,height .12s,background .12s';
      root.append(label, cursor);
      document.body.append(root);
      const render = () => {
        const data = JSON.parse(sessionStorage.getItem('record-caption') ?? '{}') as { stage?: string; line?: string };
        eyebrow.textContent = data.stage ?? '';
        body.textContent = data.line ?? '';
        label.style.display = data.line ? 'block' : 'none';
      };
      render();
      window.addEventListener('record-caption', render);
      document.addEventListener('pointermove', e => {
        cursor.style.display = 'block';
        cursor.style.left = e.clientX + 'px';
        cursor.style.top = e.clientY + 'px';
      }, true);
      document.addEventListener('pointerdown', () => { cursor.style.width = '39px'; cursor.style.height = '39px'; cursor.style.background = '#eab65bba'; }, true);
      document.addEventListener('pointerup', () => { cursor.style.width = '27px'; cursor.style.height = '27px'; cursor.style.background = '#d9913580'; }, true);
    };
    if (document.body) install();
    else document.addEventListener('DOMContentLoaded', install, { once: true });
  });
  const page = await context.newPage();
  const video = page.video()!;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let success = false;
  try {
    await page.goto('/studio');
    await expect(page.getByText('Chưa có album nào.')).toBeVisible();
    await caption(page, 'Tráp Ảnh · Hướng dẫn studio', 'Từ gửi album đến nhận danh sách ảnh khách đã chọn — chỉ trong một quy trình.', 3500);

    await caption(page, '01 · Studio / Tạo album', 'Tạo album mới rồi nhập thông tin và số lượng ảnh trong gói.');
    await click(page, page.getByRole('link', { name: 'Tạo album đầu tiên' }));
    await fill(page, page.getByLabel(/^Tên album/), title);
    await fill(page, page.getByLabel(/^Mã album/), 'ML-' + randomUUID().slice(0, 4).toUpperCase());
    await fill(page, page.getByLabel(/^Số ảnh được chọn/), String(quota));
    await fill(page, page.getByLabel('Số lượng ảnh cổng'), '1');
    await fill(page, page.getByLabel('Số lượng ảnh để bàn'), '1');
    await caption(page, '01 · Studio / Tạo album', 'Gói demo: 50 ảnh chỉnh sửa, 1 ảnh cổng và 1 ảnh để bàn.', 2000);
    const created = page.waitForResponse(r => new URL(r.url()).pathname === '/api/albums' && r.request().method() === 'POST');
    await click(page, page.getByRole('button', { name: 'Tạo album', exact: true }));
    const res = await created;
    expect(res.status()).toBe(201);
    const album = await res.json() as { id: string; publicToken: string };
    studio.albumIds.push(album.id);
    await expect(page.getByRole('tab', { name: 'Upload', selected: true })).toBeVisible();

    await caption(page, '02 · Studio / Tải ảnh', 'Bấm Chọn ảnh từ máy để tải 60 ảnh lên album.');
    const chooser = page.waitForEvent('filechooser');
    await click(page, page.getByText('Chọn ảnh từ máy', { exact: true }), 150);
    await (await chooser).setFiles(names.map(name => join(photoDir, name)));
    await expect(page.getByText(`Xong ${albumCount}/${albumCount}`, { exact: false })).toBeVisible({ timeout: 180_000 });
    await pause(page, 2500);
    await click(page, page.getByRole('tab', { name: 'Ảnh', exact: true }));
    await expect(page.getByRole('button', { name: 'Xem ảnh ' + names[0] })).toBeVisible();
    await pause(page, 2000);

    await caption(page, '03 · Studio / Gửi album', 'Gửi album cho khách, sau đó copy link để gửi qua Zalo, Messenger hoặc email.');
    await click(page, page.getByRole('button', { name: 'Gửi cho khách', exact: true }));
    await click(page, page.getByRole('dialog', { name: 'Gửi album cho khách?' }).getByRole('button', { name: 'Gửi cho khách' }));
    await expect(page.getByText('Đã gửi', { exact: true })).toBeVisible();
    await click(page, page.getByRole('button', { name: 'Copy link khách' }));
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toBe(BASE_URL + '/a/' + album.publicToken);
    await caption(page, '03 · Studio / Chia sẻ link', 'Link đã được sao chép. Khách chỉ cần mở link, không cần tài khoản studio.', 2600);

    await caption(page, '04 · Khách hàng / Mở album', 'Khách mở đúng link studio vừa gửi.');
    await page.goto(link);
    await expect(page.locator('main h1')).toHaveText(title);
    const reminder = page.getByRole('dialog', { name: 'Nhắc tải ảnh về lưu' });
    if (await reminder.isVisible()) await click(page, reminder.getByRole('button', { name: 'Đã hiểu' }));
    const skip = page.getByRole('button', { name: 'Bỏ qua', exact: true });
    if (await skip.isVisible()) await click(page, skip);
    await pause(page, 2200);

    await caption(page, '04 · Khách hàng / Chọn ảnh', 'Thả tim ảnh yêu thích. Lần đầu, khách nhập tên để studio biết ai đã chọn.');
    await click(page, page.getByRole('button', { name: 'Chọn ' + names[0], exact: true }));
    const guestName = page.getByRole('dialog', { name: 'Bạn là ai trong nhà?' });
    await fill(page, guestName.getByLabel('Tên của bạn'), 'Cô dâu');
    await click(page, guestName.getByRole('button', { name: 'Tiếp tục' }));
    await expect(page.getByRole('button', { name: 'Bỏ chọn ' + names[0], exact: true })).toBeVisible();
    for (const [index, name] of selectedNames.slice(1).entries()) {
      if (index === 2) await caption(page, '04 · Khách hàng / Chọn ảnh', 'Tiếp tục thả tim đến khi đủ 50 ảnh theo gói. Lượt chọn được lưu tự động.', 1000);
      const saved = page.waitForResponse(r => /\/picks\/[^/]+$/.test(new URL(r.url()).pathname) && r.request().method() === 'PUT');
      await click(page, page.getByRole('button', { name: 'Chọn ' + name, exact: true }), index < 2 ? 900 : 150, index >= 2);
      expect((await saved).ok(), `Lưu ảnh ${name}`).toBe(true);
      await expect(page.getByRole('button', { name: 'Bỏ chọn ' + name, exact: true })).toBeVisible();
    }
    await caption(page, '04 · Khách hàng / Chọn đủ gói', 'Đã hoàn thành lựa chọn 50 ảnh yêu thích.', 1800);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await pause(page, 1000);

    await caption(page, '05 · Khách hàng / Chọn ảnh in', 'Mở ảnh cần in và đánh dấu Ảnh cổng.');
    await click(page, page.getByRole('button', { name: 'Xem ảnh ' + gateName }));
    const gateViewer = page.getByRole('dialog', { name: 'Ảnh ' + gateName });
    const gate = gateViewer.getByRole('button', { name: 'Ảnh cổng', exact: true });
    await click(page, gate);
    await expect(gate).toHaveAttribute('aria-pressed', 'true');

    await click(page, gateViewer.getByRole('button', { name: 'Đóng', exact: true }));
    await caption(page, '05 · Khách hàng / Chọn ảnh in', 'Tương tự, đánh dấu ảnh cần in để bàn.');
    await click(page, page.getByRole('button', { name: 'Xem ảnh ' + tableName }));
    const tableViewer = page.getByRole('dialog', { name: 'Ảnh ' + tableName });
    const table = tableViewer.getByRole('button', { name: 'Ảnh để bàn', exact: true });
    await click(page, table);
    await expect(table).toHaveAttribute('aria-pressed', 'true');
    await click(page, tableViewer.getByRole('button', { name: 'Đóng', exact: true }));

    await caption(page, '06 · Khách hàng / Góp ý', 'Gửi yêu cầu chỉnh sửa trực tiếp trên từng ảnh, không cần ghi lại mã file.');
    await click(page, page.getByRole('button', { name: 'Xem ảnh ' + gateName }));
    await click(page, gateViewer.getByRole('button', { name: /^Góp ý/ }));
    await fill(page, gateViewer.getByLabel('Nội dung góp ý'), 'Studio chỉnh sáng da và giữ màu tự nhiên giúp em nhé.');
    await click(page, gateViewer.getByRole('button', { name: 'Gửi góp ý' }));
    await expect(gateViewer.getByText('Studio chỉnh sáng da và giữ màu tự nhiên giúp em nhé.')).toBeVisible();
    await pause(page, 2700);
    await click(page, gateViewer.getByRole('button', { name: 'Đóng', exact: true }));

    await caption(page, '07 · Khách hàng / Chốt danh sách', 'Kiểm tra số ảnh chỉnh sửa, ảnh cổng và ảnh để bàn trước khi gửi studio.');
    await click(page, page.getByRole('button', { name: 'Chốt danh sách' }));
    const submit = page.getByRole('dialog', { name: 'Mình chốt ảnh và gửi studio nhé?' });
    await expect(submit.getByText('Ảnh cổng: 1 · Ảnh để bàn: 1 · Ảnh thả tim: 50')).toBeVisible();
    await pause(page, 3000);
    await click(page, submit.getByRole('button', { name: 'Chốt và gửi studio' }));
    await expect(page.getByText(/Đã chốt danh sách ảnh/)).toBeVisible();
    await caption(page, '07 · Khách hàng / Hoàn tất', 'Danh sách đã được chốt và gửi về studio.', 2700);

    await caption(page, '08 · Studio / Nhận kết quả', 'Quay lại studio để kiểm tra album khách đã chốt.');
    await page.goto('/studio');
    await click(page, page.getByRole('tab', { name: /^Khách đã chốt/ }));
    await click(page, page.getByRole('list', { name: 'Danh sách album' }).getByText(title));
    await expect(page.getByText('Người chọn: Cô dâu')).toBeVisible();
    await caption(page, '08 · Studio / Review', 'Bấm Khách chọn để lọc đúng những ảnh khách đã chốt.');
    const pickedFilter = page.getByRole('group', { name: 'Lọc ảnh' })
      .getByRole('button', { name: 'Khách chọn 50', exact: true });
    await click(page, pickedFilter);
    await expect(pickedFilter).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /^Xem ảnh MINH-LAN-/ })).toHaveCount(quota);
    await caption(page, '08 · Studio / Review', 'Studio thấy ngay 50 ảnh khách chọn, nhãn ảnh in và người chọn.', 2500);
    await click(page, page.getByRole('button', { name: 'Xem ảnh ' + gateName }));
    const viewer = page.getByRole('dialog', { name: 'Ảnh ' + gateName });
    await expect(viewer.getByText('Studio chỉnh sáng da và giữ màu tự nhiên giúp em nhé.')).toBeVisible();
    await caption(page, '08 · Studio / Review góp ý', 'Xem lại yêu cầu của khách ngay cạnh ảnh cần chỉnh.', 2500);
    await page.keyboard.press('Escape');
    await expect(viewer).toBeHidden();

    await caption(page, '09 · Studio / Xuất danh sách', 'Xuất danh sách để lọc chính xác file ảnh trong Lightroom hoặc Capture One.');
    await click(page, page.getByRole('button', { name: 'Xuất danh sách', exact: true }));
    const exp = page.getByRole('dialog', { name: 'Xuất danh sách ảnh' });
    await expect(exp.getByLabel('Chuỗi lọc Lightroom')).toHaveValue(expectedFilter);
    await click(page, exp.getByRole('button', { name: 'Copy chuỗi lọc' }));
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expectedFilter);
    await pause(page, 1200);
    await caption(page, '09 · Studio / Xuất danh sách', 'Tải CSV chi tiết hoặc TXT, xuất riêng ảnh cổng và ảnh để bàn khi cần.');
    const csvPromise = page.waitForEvent('download');
    await click(page, exp.getByRole('button', { name: 'Tải CSV chi tiết' }));
    const csv = await csvPromise;
    const csvPath = join(output, 'Danh-sach-demo.csv');
    await csv.saveAs(csvPath);
    const csvText = await readFile(csvPath, 'utf8');
    expect(csvText.match(/MINH-LAN-\d{3}\.jpg/g)?.length).toBe(quota);
    expect(csvText).toContain('Studio chỉnh sáng da và giữ màu tự nhiên giúp em nhé.');
    await click(page, exp.getByRole('radio', { name: 'Ảnh cổng (1)' }));
    await expect(exp.getByLabel('Chuỗi lọc Lightroom')).toHaveValue(gateName.replace(/\.jpg$/, ''));
    const txtPromise = page.waitForEvent('download');
    await click(page, exp.getByRole('button', { name: /Tải .txt/ }));
    const txt = await txtPromise;
    await txt.saveAs(join(output, 'Anh-cong-demo.txt'));
    await click(page, exp.getByRole('radio', { name: 'Ảnh để bàn (1)' }));
    await expect(exp.getByLabel('Chuỗi lọc Lightroom')).toHaveValue(tableName.replace(/\.jpg$/, ''));
    await pause(page, 2000);
    await page.keyboard.press('Escape');
    await expect(exp).toBeHidden();
    await caption(page, 'Tráp Ảnh · Chọn ảnh dễ dàng hơn', 'Một link cho khách. Một danh sách rõ ràng cho studio. Ít thao tác thủ công hơn.', 5000);
    success = true;
  } finally {
    await context.close(); // Playwright hoàn tất ghi file khi đóng context.
    const target = join(output, success ? `Trap-Anh-Huong-Dan-Studio-FullHD-${stamp}.webm` : `Chua-hoan-tat-${stamp}.webm`);
    await video.saveAs(target);
    console.log('Video:', target);
    if (success) {
      // Hậu kỳ tự động từ video 1080p gốc; không upscale, không tái sử dụng bản cũ 900p.
      const converted = spawnSync(process.execPath, [fileURLToPath(new URL('./export-fullhd.mjs', import.meta.url)), target], { stdio: 'inherit', timeout: 300_000 });
      if (converted.status === 0) {
        console.log('Đã xuất MP4 Full HD và nhạc piano.');
      } else {
        console.log('Đã quay thành công bản WebM Full HD; chưa xuất được MP4. Có thể chạy lại export-fullhd.mjs riêng, không phải quay lại.');
      }
    }
  }
});

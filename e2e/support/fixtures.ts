import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test as base, expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { BASE_URL } from '../env.js';

const FIXTURES = new URL('../fixtures/', import.meta.url);
export const fixturePath = (name: string) => new URL(name, FIXTURES).pathname;

interface AlbumBody {
  code?: string;
  title?: string;
  quota?: number | null;
  pin?: string | null;
  selectionDeadline?: string | null;
}

export interface CreatedAlbum {
  id: string;
  publicToken: string;
  folderId: string;
  title: string;
}

/**
 * Một studio thật trên server E2E, thao tác qua API để chuẩn bị dữ liệu nhanh.
 * Test nào cần kiểm giao diện studio thì đăng nhập browser context bằng `signIn`.
 */
export class Studio {
  readonly albumIds: string[] = [];

  constructor(
    readonly api: APIRequestContext,
    readonly name: string,
  ) {}

  async createAlbum(body: AlbumBody = {}): Promise<CreatedAlbum> {
    const res = await this.api.post('/api/albums', {
      data: { code: `E2E-${randomUUID().slice(0, 8)}`, title: 'Album E2E', ...body },
    });
    expect(res.status(), await res.text()).toBe(201);
    const album = (await res.json()) as { id: string; publicToken: string; title: string; folders: { id: string }[] };
    this.albumIds.push(album.id);
    return { id: album.id, publicToken: album.publicToken, title: album.title, folderId: album.folders[0]?.id ?? '' };
  }

  /** Đi đúng luồng của trình duyệt: presign → PUT thẳng lên S3 → finalize. */
  async upload(album: CreatedAlbum, fileNames: string[], kind: 'ORIGINAL' | 'EDITED' = 'ORIGINAL'): Promise<void> {
    const files = fileNames.map((fileName) => {
      const bytes = readFileSync(fixturePath(fileName));
      return { fileName, bytes, contentType: fileName.endsWith('.png') ? 'image/png' : 'image/jpeg' };
    });
    const folder = kind === 'ORIGINAL' ? { folderId: album.folderId } : {};
    const presign = await this.api.post(`/api/albums/${album.id}/uploads`, {
      data: { kind, ...folder, files: files.map((f) => ({ fileName: f.fileName, contentType: f.contentType, sizeBytes: f.bytes.length })) },
    });
    expect(presign.status(), await presign.text()).toBe(200);
    const { uploads } = (await presign.json()) as { uploads: { fileName: string; key: string; url: string }[] };
    for (const [i, u] of uploads.entries()) {
      const file = files[i];
      if (!file) throw new Error('Presign trả thừa upload');
      const put = await this.api.put(u.url, { data: file.bytes, headers: { 'Content-Type': file.contentType } });
      expect(put.ok(), `PUT ${u.fileName} lên S3`).toBe(true);
      const fin = await this.api.post(`/api/albums/${album.id}/photos`, { data: { kind, key: u.key, fileName: u.fileName, ...folder } });
      expect(fin.ok(), await fin.text()).toBe(true);
    }
  }

  async action(album: CreatedAlbum, action: 'send' | 'unlock' | 'start-editing' | 'deliver'): Promise<void> {
    const res = await this.api.post(`/api/albums/${album.id}/${action}`);
    expect(res.status(), await res.text()).toBe(200);
  }

  async update(album: CreatedAlbum, body: Record<string, unknown>): Promise<void> {
    const res = await this.api.patch(`/api/albums/${album.id}`, { data: body });
    expect(res.status(), await res.text()).toBe(200);
  }

  /** Album đã có ảnh và đã gửi cho khách. */
  async sentAlbum(body: AlbumBody = {}, photos = ['IMG_0001.jpg', 'IMG_0002.jpg', 'IMG_0003.jpg']): Promise<CreatedAlbum> {
    const album = await this.createAlbum(body);
    await this.upload(album, photos);
    await this.action(album, 'send');
    return album;
  }

  /** Cho browser context dùng phiên đăng nhập của studio này. */
  async signIn(context: BrowserContext): Promise<void> {
    await context.addCookies((await this.api.storageState()).cookies);
  }
}

export async function registerStudio(api: APIRequestContext, name: string): Promise<Studio> {
  const res = await api.post('/api/auth/register', {
    data: { studioName: name, email: `e2e-${randomUUID()}@studio.test`, password: `e2e-${randomUUID()}` },
  });
  expect(res.status(), await res.text()).toBe(201);
  return new Studio(api, name);
}

export const test = base.extend<{ studio: Studio }>({
  studio: async ({ playwright }, use) => {
    const ip = `2001:db8:${randomUUID().slice(0, 4)}:${randomUUID().slice(0, 4)}::1`;
    const api = await playwright.request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
    const studio = await registerStudio(api, `Studio E2E ${randomUUID().slice(0, 4)}`);
    await use(studio);
    // Xoá album qua API để server dọn luôn file trên bucket E2E, không để rác tích dần.
    for (const id of studio.albumIds) await api.delete(`/api/albums/${id}`);
    await api.dispose();
  },
});
export { expect };

// ---- Phía khách ----

/** Mở album, có thể chuẩn bị trước phiên khách đã khai tên cho bài kiểm thử. */
export async function openAsGuest(page: Page, album: CreatedAlbum, name?: string): Promise<void> {
  // Tour thao tác trên ảnh có bộ E2E riêng; không che vùng vuốt/zoom của các test nghiệp vụ.
  await page.addInitScript(() => localStorage.setItem('trap-anh:album:photo-guide-v2-seen', '1'));
  if (name) {
    const joined = await page.request.post(`/api/public/a/${album.publicToken}/choosers`, {
      data: { displayName: name },
    });
    expect(joined.ok(), await joined.text()).toBe(true);
  }
  await page.goto(`/a/${album.publicToken}`);
  await expect(page.locator('main h1')).toHaveText(album.title);
  const reminder = page.getByRole('dialog', { name: 'Nhắc tải ảnh về lưu' });
  if (await reminder.isVisible()) await reminder.getByRole('button', { name: 'Đã hiểu' }).click();
  const skipGuide = page.getByRole('button', { name: 'Bỏ qua', exact: true });
  if (await skipGuide.isVisible()) await skipGuide.click();
}

export const pickButton = (page: Page, fileName: string) =>
  page.getByRole('button', { name: new RegExp(`^(Chọn|Bỏ chọn) ${fileName.replace('.', '\\.')}$`) });

// Nút đổi trạng thái ngay khi bấm (optimistic), trước khi server lưu: chờ cả response
// để bước sau đọc số liệu từ server hay thao tác tiếp không bị race.
async function togglePick(page: Page, fileName: string, picked: boolean): Promise<void> {
  const saved = page.waitForResponse(
    (r) => /\/picks\/[^/]+$/.test(new URL(r.url()).pathname) && r.request().method() === (picked ? 'PUT' : 'DELETE'),
  );
  await page.getByRole('button', { name: `${picked ? 'Chọn' : 'Bỏ chọn'} ${fileName}`, exact: true }).click();
  expect((await saved).ok(), `server lưu lượt ${picked ? 'chọn' : 'bỏ chọn'} ${fileName}`).toBe(true);
  await expect(page.getByRole('button', { name: `${picked ? 'Bỏ chọn' : 'Chọn'} ${fileName}`, exact: true })).toBeVisible();
}

export const pick = (page: Page, fileName: string) => togglePick(page, fileName, true);
export const unpick = (page: Page, fileName: string) => togglePick(page, fileName, false);

export async function submitPicks(page: Page): Promise<void> {
  // Nút Chốt ở thanh trên cùng luôn có khi đã chọn ảnh; nút ở pill chỉ hiện khi chọn đủ quota.
  await page.getByRole('button', { name: 'Chốt danh sách' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Mình chốt ảnh và gửi studio nhé?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Chốt và gửi studio' }).click();
  await expect(page.getByText(/Đã chốt danh sách ảnh/)).toBeVisible();
}

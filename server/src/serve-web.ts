import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { API_PREFIX } from './configure-app.js';

export interface SharePreview {
  title: string;
  description: string;
  imagePath: string | null;
}

// Khớp các nhánh cấp đầu trong web/src/routes.tsx. Đường dẫn khác vẫn hiện trang không tìm thấy, nhưng với mã 404.
const APP_PATH = /^\/(?:a\/[^/]+|thong-bao-email|health|(?:studio|admin)(?:\/.*)?)\/?$/;

export function serveWeb(
  app: NestExpressApplication,
  webDir: string,
  findPreview: (albumToken: string) => Promise<SharePreview | null>,
): void {
  const logger = new Logger('ServeWeb');
  const englishLanding = join(webDir, 'en.html');
  const appShell = join(webDir, 'app.html');
  const shellHtml = readFileSync(appShell, 'utf8');
  // Trang chủ là index.html đã có sẵn nội dung, do phần file tĩnh trả về.
  app.useStaticAssets(webDir);
  const express = app.getHttpAdapter().getInstance();
  express.get('/en', (_req, res) => { res.sendFile(englishLanding); });
  express.get('/a/:token', async (req, res, next) => {
    if (!req.accepts('html')) return next();
    // Thiếu phần xem trước thì khách vẫn phải mở được album.
    const preview = await findPreview(req.params.token).catch((err: unknown) => {
      logger.warn(`Không đọc được phần xem trước của album: ${err instanceof Error ? err.name : 'lỗi lạ'}`);
      return null;
    });
    if (!preview) return next();
    // Zalo, Facebook cần địa chỉ tuyệt đối. Production luôn đứng sau proxy HTTPS nên req.protocol có thể là http.
    const html = withPreview(shellHtml, preview, `https://${req.get('host') ?? ''}`);
    res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-cache' }).type('html').send(html);
  });
  express.get('/{*path}', (req, res, next) => {
    const path = req.path.toLowerCase();
    if (path === `/${API_PREFIX}` || path.startsWith(`/${API_PREFIX}/`) || !req.accepts('html')) {
      return next();
    }
    // Dùng header thay vì chặn trong robots.txt: Google phải đọc được trang mới thấy lệnh noindex.
    res.status(APP_PATH.test(path) ? 200 : 404).set('X-Robots-Tag', 'noindex, nofollow').sendFile(appShell);
  });
}

function withPreview(shell: string, preview: SharePreview, origin: string): string {
  const title = escapeHtml(preview.title);
  const description = escapeHtml(preview.description);
  const head = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    ...(preview.imagePath ? [`<meta property="og:image" content="${escapeHtml(origin + preview.imagePath)}">`] : []),
  ].join('');
  // Thay bằng hàm: tên album có thể chứa "$&", replace với chuỗi sẽ hiểu đó là lệnh chèn.
  return shell.replace(/<meta name="description"[^>]*>/, '').replace(/<title>[^<]*<\/title>/, () => head);
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

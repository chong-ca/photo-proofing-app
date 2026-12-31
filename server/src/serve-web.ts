import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { API_PREFIX } from './configure-app.js';

// Khớp các nhánh cấp đầu trong web/src/routes.tsx. Đường dẫn khác vẫn hiện trang không tìm thấy, nhưng với mã 404.
const APP_PATH = /^\/(?:a\/[^/]+|thong-bao-email|health|(?:studio|admin)(?:\/.*)?)\/?$/;

export function serveWeb(app: NestExpressApplication, webDir: string): void {
  const englishLanding = join(webDir, 'en.html');
  const appShell = join(webDir, 'app.html');
  // Trang chủ là index.html đã có sẵn nội dung, do phần file tĩnh trả về.
  app.useStaticAssets(webDir);
  const express = app.getHttpAdapter().getInstance();
  express.get('/en', (_req, res) => { res.sendFile(englishLanding); });
  express.get('/{*path}', (req, res, next) => {
    const path = req.path.toLowerCase();
    if (path === `/${API_PREFIX}` || path.startsWith(`/${API_PREFIX}/`) || !req.accepts('html')) {
      return next();
    }
    // Dùng header thay vì chặn trong robots.txt: Google phải đọc được trang mới thấy lệnh noindex.
    res.status(APP_PATH.test(path) ? 200 : 404).set('X-Robots-Tag', 'noindex, nofollow').sendFile(appShell);
  });
}

import { defineConfig, devices } from '@playwright/test';
import { API_PORT, BASE_URL, serverEnv, WEB_PORT } from './env.js';

const root = new URL('..', import.meta.url).pathname;
const env = serverEnv();

export default defineConfig({
  testDir: './tests',
  // Mỗi test tự đăng ký studio riêng nên chạy song song được.
  fullyParallel: true,
  workers: 3,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    baseURL: BASE_URL,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /mobile\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'mobile',
      testMatch: /(?:mobile|guide)\.spec\.ts/,
      // Khung iPhone 13 nhưng chạy Chromium: dùng trình duyệt có sẵn, vẫn có cảm ứng và isMobile.
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent: devices['Pixel 7'].userAgent,
      },
    },
    // Safari iOS mô phỏng bổ sung khi người chạy đã cài WebKit; mặc định không cần tải browser khác.
    ...(process.env.MOBILE_WEBKIT === '1' ? [{
      name: 'mobile-webkit',
      testMatch: /(?:mobile|guide)\.spec\.ts/,
      use: { ...devices['iPhone 13'], browserName: 'webkit' as const },
    }] : []),
  ],
  webServer: [
    {
      // Chỉ migrate deploy (tạo DB nếu chưa có), không reset: mỗi test tự tạo studio riêng
      // và tự xoá album khi xong, nên dữ liệu các lần chạy không giẫm lên nhau.
      command: 'npm run db:deploy -w @trap-anh/server && npm run build -w @trap-anh/server && node server/dist/main.js',
      cwd: root,
      env,
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // Vite 8 khoá theo dự án dù dev và E2E dùng hai cổng khác nhau.
      command: 'npm run dev -w @trap-anh/web -- --bypass-lock',
      cwd: root,
      env: { API_PORT: String(API_PORT), WEB_PORT: String(WEB_PORT), VITE_UI_GUIDES_ENABLED: process.env.VITE_UI_GUIDES_ENABLED ?? 'false' },
      url: BASE_URL,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});

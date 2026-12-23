import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.js';

// Độc lập với test suite chính; dùng lại DB/bucket và webServer E2E an toàn.
export default defineConfig({
  ...base,
  testDir: './recording',
  fullyParallel: false,
  workers: 1,
  timeout: 600_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  outputDir: 'test-results/tutorial',
  projects: [{
    name: 'studio-tutorial',
    use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } },
  }],
});

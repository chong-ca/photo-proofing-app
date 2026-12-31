import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const apiPort = Number(process.env.API_PORT ?? 4100);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // prerender.mjs đọc manifest để biết file CSS của trang chủ.
  build: { manifest: true },
  server: {
    port: Number(process.env.WEB_PORT ?? 4101),
    // Lỡ trùng cổng mà Vite âm thầm nhảy sang cổng khác thì proxy và link chia sẻ đều sai.
    strictPort: true,
    // Cùng origin với API giống prod, để cookie phiên studio không bị chặn khi dev.
    proxy: { '/api': `http://localhost:${apiPort}` },
  },
  test: {
    environment: 'jsdom',
    env: { VITE_UI_GUIDES_ENABLED: 'false' },
    setupFiles: ['./src/test-setup.ts'],
  },
});

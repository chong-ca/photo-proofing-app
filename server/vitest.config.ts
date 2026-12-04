import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';
import { buildTestEnv } from './test/test-env.js';

// esbuild của vitest không emit decorator metadata, nên Nest DI sẽ inject undefined.
// SWC emit được, giống tsc lúc build.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    environment: 'node',
    env: buildTestEnv(),
    globalSetup: ['./test/global-setup.ts'],
    // Các file integration dùng chung một DB và bucket, truncate giữa các test: chạy song song sẽ giẫm lên nhau.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});

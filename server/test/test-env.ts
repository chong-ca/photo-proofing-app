import { randomBytes } from 'node:crypto';
import { resolveTestDatabaseUrl } from './test-db-url.js';

export const TEST_BUCKET = 'proofing-test';

// Một nguồn cho cả vitest.config (worker) lẫn global-setup: global-setup không nhận `test.env`,
// nên nếu mỗi nơi tự đọc process.env thì sẽ lệch sang cấu hình dev.
export function buildTestEnv(): Record<string, string> {
  return {
    NODE_ENV: 'test',
    DATABASE_URL: resolveTestDatabaseUrl(),
    // Bucket riêng: test xoá sạch file giữa các case, không được đụng bucket dev.
    S3_BUCKET: TEST_BUCKET,
    S3_ENDPOINT: process.env.S3_ENDPOINT ?? 'http://localhost:9100',
    S3_REGION: 'us-east-1',
    S3_ACCESS_KEY_ID: 'test',
    S3_SECRET_ACCESS_KEY: 'test',
    JWT_SECRET: randomBytes(48).toString('base64'),
    // 1 proxy tin cậy để test giả lập nhiều IP khách qua X-Forwarded-For.
    TRUST_PROXY_HOPS: '1',
  };
}

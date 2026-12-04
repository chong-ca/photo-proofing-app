import { existsSync } from 'node:fs';

// Ưu tiên TEST_DATABASE_URL; không có thì lấy DATABASE_URL của dev và đổi tên DB thành <db>_test.
export function resolveTestDatabaseUrl(): string {
  const rootEnv = new URL('../../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const explicit = process.env.TEST_DATABASE_URL;
  const base = explicit ?? process.env.DATABASE_URL;
  if (!base) throw new Error('Cần TEST_DATABASE_URL hoặc DATABASE_URL để chạy integration test');

  const url = new URL(base);
  if (!explicit) url.pathname = `${url.pathname}_test`;
  // Test truncate toàn bộ bảng: chặn cứng việc trỏ nhầm vào DB không phải DB test.
  if (!url.pathname.endsWith('_test')) {
    throw new Error(`Từ chối chạy test trên DB "${url.pathname.slice(1)}": tên DB phải kết thúc bằng _test`);
  }
  return url.toString();
}

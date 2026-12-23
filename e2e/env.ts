import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';

// Cổng riêng để chạy E2E song song với dev server (4100/4101) mà không đụng nhau.
export const API_PORT = 4200;
export const WEB_PORT = 4201;
export const BASE_URL = `http://localhost:${WEB_PORT}`;
export const E2E_BUCKET = 'proofing-e2e';

// Ưu tiên E2E_DATABASE_URL; không có thì lấy DATABASE_URL của dev và đổi tên DB thành <db>_e2e.
export function resolveE2eDatabaseUrl(): string {
  const rootEnv = new URL('../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const explicit = process.env.E2E_DATABASE_URL;
  const base = explicit ?? process.env.DATABASE_URL;
  if (!base) throw new Error('Cần E2E_DATABASE_URL hoặc DATABASE_URL để chạy E2E');

  const url = new URL(base);
  if (!explicit) url.pathname = `${url.pathname}_e2e`;
  // Mỗi lần chạy E2E reset sạch DB: chặn cứng việc trỏ nhầm vào DB dev.
  if (!url.pathname.endsWith('_e2e')) {
    throw new Error(`Từ chối chạy E2E trên DB "${url.pathname.slice(1)}": tên DB phải kết thúc bằng _e2e`);
  }
  return url.toString();
}

/** Biến môi trường cho server E2E: DB và bucket riêng, không dùng chung secret với dev. */
export function serverEnv(): Record<string, string> {
  return {
    NODE_ENV: 'test',
    TRUST_PROXY_HOPS: '1', // Test IP riêng cho mỗi studio; production không dùng cấu hình này.
    DATABASE_URL: resolveE2eDatabaseUrl(),
    S3_BUCKET: E2E_BUCKET,
    S3_ENDPOINT: process.env.S3_ENDPOINT ?? 'http://localhost:9100',
    S3_REGION: 'us-east-1',
    S3_ACCESS_KEY_ID: 'e2e',
    S3_SECRET_ACCESS_KEY: 'e2e',
    JWT_SECRET: randomBytes(48).toString('base64'),
    API_PORT: String(API_PORT),
    WEB_PORT: String(WEB_PORT),
  };
}

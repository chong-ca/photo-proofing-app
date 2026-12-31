import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5436/db',
  JWT_SECRET: 'x'.repeat(32),
  S3_BUCKET: 'bucket',
  S3_ACCESS_KEY_ID: 'k',
  S3_SECRET_ACCESS_KEY: 's',
};

describe('loadEnv', () => {
  it('nhận cấu hình hợp lệ và điền mặc định', () => {
    const env = loadEnv(valid);
    expect(env.NODE_ENV).toBe('development');
    expect(env.S3_REGION).toBe('us-east-1');
  });

  it('từ chối JWT_SECRET ngắn hơn 32 ký tự', () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: 'x'.repeat(31) })).toThrow(/JWT_SECRET/);
  });

  it('báo tên biến thiếu nhưng không in giá trị bí mật', () => {
    const secret = 'super-secret-value-that-is-not-long';
    try {
      loadEnv({ ...valid, JWT_SECRET: secret, S3_BUCKET: undefined });
      expect.unreachable();
    } catch (err) {
      const message = (err as Error).message;
      expect(message).toMatch(/S3_BUCKET/);
      expect(message).not.toContain(secret);
    }
  });

  it('từ chối S3_ENDPOINT không phải URL', () => {
    expect(() => loadEnv({ ...valid, S3_ENDPOINT: 'localhost:9100' })).toThrow(/S3_ENDPOINT/);
  });

  it('hỗ trợ nhiều origin CORS hợp lệ và giữ tương thích với biến cũ', () => {
    const env = loadEnv({ ...valid, S3_CORS_ORIGIN: 'https://trap-anh.up.railway.app', S3_CORS_ORIGINS: 'https://trapanh.shop, https://trap-anh.up.railway.app' });
    expect(env.S3_CORS_ORIGIN).toBe('https://trap-anh.up.railway.app');
    expect(env.S3_CORS_ORIGINS).toEqual(['https://trapanh.shop', 'https://trap-anh.up.railway.app']);
  });

  it('từ chối wildcard hoặc URL sai khi cấu hình nhiều origin', () => {
    expect(() => loadEnv({ ...valid, S3_CORS_ORIGINS: 'https://trapanh.shop, *' })).toThrow(/S3_CORS_ORIGINS/);
  });

  it('job dọn kho: mặc định bật với ngưỡng 500, từ chối giá trị sai', () => {
    expect(loadEnv(valid)).toMatchObject({ STORAGE_CLEANUP_ENABLED: true, STORAGE_ORPHAN_MAX_DELETE: 500 });
    expect(loadEnv({ ...valid, STORAGE_CLEANUP_ENABLED: 'false' }).STORAGE_CLEANUP_ENABLED).toBe(false);
    expect(() => loadEnv({ ...valid, STORAGE_CLEANUP_ENABLED: 'off' })).toThrow(/STORAGE_CLEANUP_ENABLED/);
    expect(() => loadEnv({ ...valid, STORAGE_ORPHAN_MAX_DELETE: '0' })).toThrow(/STORAGE_ORPHAN_MAX_DELETE/);
  });

  it('job nền chạy trong tiến trình web, trừ khi tắt để chạy worker riêng', () => {
    expect(loadEnv(valid).BACKGROUND_JOBS_IN_WEB).toBe(true);
    expect(loadEnv({ ...valid, BACKGROUND_JOBS_IN_WEB: 'false' }).BACKGROUND_JOBS_IN_WEB).toBe(false);
    expect(() => loadEnv({ ...valid, BACKGROUND_JOBS_IN_WEB: 'no' })).toThrow(/BACKGROUND_JOBS_IN_WEB/);
  });

  it('link demo cần đủ email và token 43 ký tự', () => {
    const token = 'a'.repeat(43);
    expect(loadEnv({ ...valid, DEMO_LOGIN_EMAIL: 'Demo@Test.vn', DEMO_LOGIN_TOKEN: token }).DEMO_LOGIN_EMAIL).toBe('demo@test.vn');
    expect(() => loadEnv({ ...valid, DEMO_LOGIN_EMAIL: 'demo@test.vn' })).toThrow(/DEMO_LOGIN_TOKEN/);
    expect(() => loadEnv({ ...valid, DEMO_LOGIN_TOKEN: token })).toThrow(/DEMO_LOGIN_TOKEN/);
    expect(() => loadEnv({ ...valid, DEMO_LOGIN_EMAIL: 'demo@test.vn', DEMO_LOGIN_TOKEN: 'ngan' })).toThrow(/DEMO_LOGIN_TOKEN/);
  });
});

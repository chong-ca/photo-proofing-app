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
});

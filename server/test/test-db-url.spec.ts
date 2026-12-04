import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveTestDatabaseUrl } from './test-db-url.js';

describe('resolveTestDatabaseUrl', () => {
  let saved: NodeJS.ProcessEnv;

  beforeEach(() => {
    saved = { ...process.env };
  });

  afterEach(() => {
    process.env = saved;
  });

  it('thêm hậu tố _test vào tên DB của DATABASE_URL', () => {
    delete process.env.TEST_DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5436/proofing';
    expect(resolveTestDatabaseUrl()).toBe('postgresql://u:p@localhost:5436/proofing_test');
  });

  it('dùng nguyên TEST_DATABASE_URL khi được set', () => {
    process.env.TEST_DATABASE_URL = 'postgresql://u:p@db:5432/ci_test';
    expect(resolveTestDatabaseUrl()).toBe('postgresql://u:p@db:5432/ci_test');
  });

  it('từ chối TEST_DATABASE_URL trỏ vào DB không phải DB test', () => {
    process.env.TEST_DATABASE_URL = 'postgresql://u:p@localhost:5436/proofing';
    expect(() => resolveTestDatabaseUrl()).toThrow(/phải kết thúc bằng _test/);
  });
});

import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from './health.js';

describe('healthResponseSchema', () => {
  const valid = { status: 'ok', version: '0.1.0', time: '2026-12-03T10:00:00.000Z' };

  it('chấp nhận response hợp lệ', () => {
    expect(healthResponseSchema.parse(valid)).toEqual(valid);
  });

  it('từ chối status khác "ok"', () => {
    expect(healthResponseSchema.safeParse({ ...valid, status: 'degraded' }).success).toBe(false);
  });

  it('từ chối version rỗng', () => {
    expect(healthResponseSchema.safeParse({ ...valid, version: '' }).success).toBe(false);
  });

  it('từ chối time không phải ISO datetime', () => {
    expect(healthResponseSchema.safeParse({ ...valid, time: '03/12/2026' }).success).toBe(false);
  });

  it('từ chối thiếu field', () => {
    expect(healthResponseSchema.safeParse({ status: 'ok' }).success).toBe(false);
  });
});

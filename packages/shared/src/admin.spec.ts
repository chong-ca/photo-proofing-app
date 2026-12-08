import { describe, expect, it } from 'vitest';
import {
  albumsPerMonthLimit,
  createPlanRequestSchema,
  startOfVnMonth,
  updateAdminStudioRequestSchema,
  updatePlanRequestSchema,
} from './admin.js';

const NOW = new Date('2026-12-05T03:00:00.000Z');

describe('albumsPerMonthLimit', () => {
  const free = { albumsPerMonth: 5 };

  it('studio chưa gán gói: không giới hạn, kể cả khi có gói mặc định', () => {
    expect(albumsPerMonthLimit({ plan: null, planExpiresAt: null }, free, NOW)).toBeNull();
  });

  it('gói không có hạn: dùng giới hạn của gói', () => {
    expect(albumsPerMonthLimit({ plan: { albumsPerMonth: 30 }, planExpiresAt: null }, free, NOW)).toBe(30);
  });

  it('gói không giới hạn album trả null', () => {
    expect(albumsPerMonthLimit({ plan: { albumsPerMonth: null }, planExpiresAt: null }, free, NOW)).toBeNull();
  });

  it('còn 1ms trước hạn vẫn dùng gói; đúng mốc hết hạn thì rơi về gói mặc định', () => {
    const plan = { albumsPerMonth: 30 };
    expect(albumsPerMonthLimit({ plan, planExpiresAt: new Date(NOW.getTime() + 1) }, free, NOW)).toBe(30);
    expect(albumsPerMonthLimit({ plan, planExpiresAt: NOW }, free, NOW)).toBe(5);
  });

  it('hết hạn mà không có gói mặc định: không giới hạn', () => {
    expect(albumsPerMonthLimit({ plan: { albumsPerMonth: 30 }, planExpiresAt: new Date(0) }, null, NOW)).toBeNull();
  });
});

describe('startOfVnMonth', () => {
  it('giữa tháng: về 00:00 ngày 1 giờ VN', () => {
    expect(startOfVnMonth(NOW).toISOString()).toBe('2026-11-30T17:00:00.000Z');
  });

  it('17:00 UTC ngày cuối tháng đã là tháng mới ở VN', () => {
    expect(startOfVnMonth(new Date('2026-11-30T16:59:59.999Z')).toISOString()).toBe('2026-10-31T17:00:00.000Z');
    expect(startOfVnMonth(new Date('2026-11-30T17:00:00.000Z')).toISOString()).toBe('2026-11-30T17:00:00.000Z');
  });

  it('sang năm mới theo giờ VN', () => {
    expect(startOfVnMonth(new Date('2026-12-31T18:00:00.000Z')).toISOString()).toBe('2026-12-31T17:00:00.000Z');
  });
});

describe('createPlanRequestSchema', () => {
  const base = { code: 'pro', name: 'Pro', priceVnd: 799_000, albumsPerMonth: null };

  it('chuẩn hoá mã và điền mặc định', () => {
    expect(createPlanRequestSchema.parse({ ...base, code: '  Pro-Max ' })).toEqual({
      ...base,
      code: 'pro-max',
      isActive: true,
      isDefault: false,
      sortOrder: 0,
    });
  });

  it.each([
    ['mã có khoảng trắng', { code: 'goi pro' }],
    ['mã rỗng', { code: '' }],
    ['tên rỗng', { name: '   ' }],
    ['giá âm', { priceVnd: -1 }],
    ['giá lẻ', { priceVnd: 1000.5 }],
    ['giá vượt INTEGER', { priceVnd: 2_147_483_648 }],
    ['0 album mỗi tháng', { albumsPerMonth: 0 }],
    ['gói mặc định nhưng tắt', { isDefault: true, isActive: false }],
  ])('%s bị từ chối', (_, override) => {
    expect(createPlanRequestSchema.safeParse({ ...base, ...override }).success).toBe(false);
  });

  it('giá 0 và 1 album mỗi tháng hợp lệ', () => {
    expect(createPlanRequestSchema.safeParse({ ...base, priceVnd: 0, albumsPerMonth: 1 }).success).toBe(true);
  });
});

describe('updatePlanRequestSchema', () => {
  it('body rỗng bị từ chối', () => {
    expect(updatePlanRequestSchema.safeParse({}).success).toBe(false);
  });

  it('không nhận code: field lạ bị bỏ nên body chỉ có code coi như rỗng', () => {
    expect(updatePlanRequestSchema.safeParse({ code: 'khac' }).success).toBe(false);
  });
});

describe('updateAdminStudioRequestSchema', () => {
  it('nhận gỡ gói và gỡ hạn bằng null', () => {
    expect(updateAdminStudioRequestSchema.parse({ planId: null, planExpiresAt: null })).toEqual({ planId: null, planExpiresAt: null });
  });

  it.each([
    ['body rỗng', {}],
    ['planId không phải uuid', { planId: 'abc' }],
    ['ngày không có múi giờ', { planExpiresAt: '2027-01-01T00:00:00' }],
    ['suspended không phải boolean', { suspended: 'yes' }],
  ])('%s bị từ chối', (_, body) => {
    expect(updateAdminStudioRequestSchema.safeParse(body).success).toBe(false);
  });
});

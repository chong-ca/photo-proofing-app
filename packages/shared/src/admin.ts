import { z } from 'zod';
import { loginRequestSchema } from './auth.js';
import { vnDate } from './album-dates.js';

// Postgres INTEGER: chặn ở schema để giá/giới hạn quá lớn trả 400 thay vì lỗi DB.
const INT_MAX = 2_147_483_647;

export const adminLoginRequestSchema = loginRequestSchema;
export type AdminLoginRequest = z.input<typeof adminLoginRequestSchema>;

export const adminUserSchema = z.object({ id: z.string(), email: z.string() });
export type AdminUser = z.infer<typeof adminUserSchema>;

// ---- Gói dịch vụ ----

/** Phần của gói mà ai cũng xem được: trang giới thiệu dùng để dựng bảng giá. */
export const publicPlanSchema = z.object({
  code: z.string(),
  name: z.string(),
  /** Giá một năm, đơn vị đồng (số nguyên). */
  priceVnd: z.number().int(),
  /** null = không giới hạn. */
  albumsPerMonth: z.number().int().nullable(),
});
export type PublicPlan = z.infer<typeof publicPlanSchema>;

export const planSchema = publicPlanSchema.extend({
  id: z.string(),
  isActive: z.boolean(),
  isDefault: z.boolean(),
  sortOrder: z.number().int(),
  studioCount: z.number().int(),
});
export type Plan = z.infer<typeof planSchema>;

const planFields = {
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Mã gói chỉ gồm chữ thường, số và dấu gạch ngang')
    .max(40, 'Mã gói tối đa 40 ký tự'),
  name: z.string().trim().min(1, 'Cần nhập tên gói').max(60, 'Tên gói tối đa 60 ký tự'),
  priceVnd: z.number('Giá phải là số').int('Giá phải là số nguyên đồng').min(0, 'Giá không được âm').max(INT_MAX, 'Giá quá lớn'),
  albumsPerMonth: z
    .number('Số album phải là số')
    .int('Số album phải là số nguyên')
    .min(1, 'Số album mỗi tháng tối thiểu là 1')
    .max(INT_MAX, 'Số album quá lớn')
    .nullable(),
  isActive: z.boolean(),
  isDefault: z.boolean(),
  sortOrder: z.number().int().min(0).max(1000),
};

// Gói mặc định là gói studio mới nhận khi đăng ký, nên phải đang bật.
const defaultMustBeActive = (v: { isActive?: boolean | undefined; isDefault?: boolean | undefined }) =>
  !(v.isDefault === true && v.isActive === false);
const DEFAULT_MUST_BE_ACTIVE = { message: 'Gói mặc định phải đang bật', path: ['isActive'] };

export const createPlanRequestSchema = z
  .object({
    ...planFields,
    isActive: planFields.isActive.default(true),
    isDefault: planFields.isDefault.default(false),
    sortOrder: planFields.sortOrder.default(0),
  })
  .refine(defaultMustBeActive, DEFAULT_MUST_BE_ACTIVE);
export type CreatePlanRequest = z.input<typeof createPlanRequestSchema>;

// Không cho đổi code: seed và dữ liệu cũ tham chiếu gói theo mã.
export const updatePlanRequestSchema = z
  .object({
    name: planFields.name,
    priceVnd: planFields.priceVnd,
    albumsPerMonth: planFields.albumsPerMonth,
    isActive: planFields.isActive,
    isDefault: planFields.isDefault,
    sortOrder: planFields.sortOrder,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Không có thay đổi nào' })
  .refine(defaultMustBeActive, DEFAULT_MUST_BE_ACTIVE);
export type UpdatePlanRequest = z.input<typeof updatePlanRequestSchema>;

// ---- Studio ----

export const adminStudioSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  /** null khi studio không còn user OWNER nào. */
  ownerEmail: z.string().nullable(),
  plan: z.object({ id: z.string(), name: z.string() }).nullable(),
  planExpiresAt: z.string().nullable(),
  suspendedAt: z.string().nullable(),
  albumCount: z.number().int(),
  /** Số album tạo trong tháng hiện tại (giờ VN): con số so với giới hạn của gói. */
  albumsThisMonth: z.number().int(),
  photoCount: z.number().int(),
  storageBytes: z.number(),
  createdAt: z.string(),
});
export type AdminStudio = z.infer<typeof adminStudioSchema>;

export const updateAdminStudioRequestSchema = z
  .object({
    planId: z.uuid('Gói không hợp lệ').nullable(),
    planExpiresAt: z.iso.datetime({ offset: true, error: 'Ngày hết hạn không hợp lệ' }).nullable(),
    suspended: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Không có thay đổi nào' });
export type UpdateAdminStudioRequest = z.input<typeof updateAdminStudioRequestSchema>;

export const adminOverviewSchema = z.object({
  studioCount: z.number().int(),
  suspendedStudioCount: z.number().int(),
  /** Studio đăng ký trong 30 ngày gần nhất. */
  newStudioCount: z.number().int(),
  albumCount: z.number().int(),
  photoCount: z.number().int(),
  storageBytes: z.number(),
});
export type AdminOverview = z.infer<typeof adminOverviewSchema>;

// ---- Giới hạn theo gói ----

export interface PlanLimitSource {
  plan: { albumsPerMonth: number | null } | null;
  planExpiresAt: Date | null;
}

/**
 * Số album studio được tạo mỗi tháng; null = không giới hạn.
 * Gói hết hạn thì tính theo gói mặc định. Studio chưa gán gói không bị giới hạn.
 */
export function albumsPerMonthLimit(
  studio: PlanLimitSource,
  defaultPlan: { albumsPerMonth: number | null } | null,
  now: Date,
): number | null {
  if (!studio.plan) return null;
  const expired = studio.planExpiresAt !== null && studio.planExpiresAt.getTime() <= now.getTime();
  if (!expired) return studio.plan.albumsPerMonth;
  return defaultPlan ? defaultPlan.albumsPerMonth : null;
}

/** 00:00 ngày 1 của tháng hiện tại theo giờ VN: mốc đếm album trong tháng. */
export function startOfVnMonth(at: Date): Date {
  const d = vnDate(at);
  return new Date(Date.UTC(d.year, d.month - 1, 1) - 7 * 60 * 60 * 1000);
}

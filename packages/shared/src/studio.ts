import { z } from 'zod';
import { commentSchema } from './public.js';

export const studioCommentSchema = commentSchema.extend({ resolved: z.boolean().default(false) });
export type StudioComment = z.infer<typeof studioCommentSchema>;
export const studioCommentListSchema = z.array(studioCommentSchema);

export const updateCommentResolutionSchema = z.object({ resolved: z.boolean() });
export type UpdateCommentResolution = z.infer<typeof updateCommentResolutionSchema>;

export const TAG_PRESETS_MAX = 20;
export const TAG_LABEL_MAX = 40;
export const DEFAULT_TAG_PRESETS = [
  'Chỉnh sáng',
  'Chỉnh màu',
  'Làm mịn da',
  'Xoá vật thể thừa',
  'Cắt lại khung ảnh',
] as const;

// Số điện thoại hiện cho khách liên hệ: chỉ cần đọc được, không ép một định dạng nhà mạng nào.
const phone = z
  .string()
  .trim()
  .regex(/^\+?\(?[0-9][0-9 .()-]{6,18}[0-9]$/,'Số điện thoại không hợp lệ');

// Website khách bấm mở: chỉ nhận http/https. Gõ thiếu "https://" thì tự thêm cho studio.
const website = z
  .string()
  .trim()
  .max(255)
  .transform((v) => (/^https?:\/\//i.test(v) ? v : `https://${v}`))
  .pipe(z.url({ protocol: /^https?$/, hostname: z.regexes.domain, error: 'Địa chỉ website không hợp lệ' }));

export const PRIMARY_COLOR_PATTERN = /^#[0-9a-f]{6}$/;
// Lưu chữ thường để so sánh và hiển thị nhất quán.
const primaryColor = z
  .string()
  .trim()
  .toLowerCase()
  .regex(PRIMARY_COLOR_PATTERN, 'Màu phải có dạng #rrggbb');

/** Chuỗi rỗng = xoá giá trị, như form để trống ô. */
const clearable = <T extends z.ZodType<string | null>>(schema: T) =>
  z.union([z.literal('').transform(() => null), schema, z.null()]);

export const studioSettingsSchema = z.object({
  name: z.string(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  website: z.string().nullable(),
  email: z.string().nullable(),
  primaryColor: z.string().nullable(),
  logoUrl: z.string().nullable(),
});
export type StudioSettings = z.infer<typeof studioSettingsSchema>;

export const updateStudioRequestSchema = z
  .object({
    name: z.string().trim().min(1, 'Cần nhập tên studio').max(120),
    phone: clearable(phone),
    address: clearable(z.string().trim().max(255, 'Địa chỉ tối đa 255 ký tự')),
    website: clearable(website),
    email: clearable(z.string().trim().max(255).pipe(z.email('Email không hợp lệ'))),
    primaryColor: clearable(primaryColor),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Không có thay đổi nào' });
export type UpdateStudioRequest = z.input<typeof updateStudioRequestSchema>;

export const tagPresetsSchema = z.object({
  labels: z
    .array(z.string().trim().min(1, 'Tag không được rỗng').max(TAG_LABEL_MAX, `Tag tối đa ${TAG_LABEL_MAX} ký tự`))
    .max(TAG_PRESETS_MAX, `Tối đa ${TAG_PRESETS_MAX} tag`)
    .refine((list) => new Set(list.map((l) => l.toLowerCase())).size === list.length, 'Có tag bị trùng'),
});
export type TagPresets = z.infer<typeof tagPresetsSchema>;

export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

export const presignLogoRequestSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp'], 'Logo chỉ nhận ảnh JPEG, PNG hoặc WebP'),
  sizeBytes: z.number().int().positive('File rỗng').max(LOGO_MAX_BYTES, 'Logo tối đa 2MB'),
});
export type PresignLogoRequest = z.input<typeof presignLogoRequestSchema>;

export const presignLogoResponseSchema = z.object({ key: z.string(), url: z.string() });
export type PresignLogoResponse = z.infer<typeof presignLogoResponseSchema>;

export const setLogoRequestSchema = z.object({ key: z.string().min(1).max(512) });
export type SetLogoRequest = z.input<typeof setLogoRequestSchema>;

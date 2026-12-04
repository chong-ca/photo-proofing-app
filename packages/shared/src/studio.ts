import { z } from 'zod';

export const TAG_PRESETS_MAX = 20;
export const TAG_LABEL_MAX = 40;

// Số điện thoại hiện cho khách liên hệ: chỉ cần đọc được, không ép một định dạng nhà mạng nào.
const phone = z
  .string()
  .trim()
  .regex(/^\+?\(?[0-9][0-9 .()-]{6,18}[0-9]$/,'Số điện thoại không hợp lệ');

export const studioSettingsSchema = z.object({ name: z.string(), phone: z.string().nullable() });
export type StudioSettings = z.infer<typeof studioSettingsSchema>;

export const updateStudioRequestSchema = z
  .object({
    name: z.string().trim().min(1, 'Cần nhập tên studio').max(120),
    // Chuỗi rỗng = xoá số điện thoại.
    phone: z.union([z.literal('').transform(() => null), phone, z.null()]),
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

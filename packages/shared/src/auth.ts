import { z } from 'zod';

export const PASSWORD_MIN = 8;
// argon2 xử lý được chuỗi dài hơn, nhưng chặn để không ai gửi mật khẩu vài MB làm nghẽn CPU.
export const PASSWORD_MAX = 128;

// Chuẩn hoá trước rồi mới validate: email dán vào thường dính khoảng trắng ở hai đầu.
const email = z.string().trim().toLowerCase().pipe(z.email('Email không hợp lệ').max(254));

const password = z
  .string()
  .min(PASSWORD_MIN, `Mật khẩu tối thiểu ${PASSWORD_MIN} ký tự`)
  .max(PASSWORD_MAX, `Mật khẩu tối đa ${PASSWORD_MAX} ký tự`);

export const registerRequestSchema = z.object({
  studioName: z.string().trim().min(1, 'Cần nhập tên studio').max(120),
  email,
  password,
});
export type RegisterRequest = z.input<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  email,
  // Không áp độ dài tối thiểu khi đăng nhập: chỉ cần so khớp, tránh lộ quy tắc qua thông báo lỗi.
  password: z.string().min(1).max(PASSWORD_MAX),
});
export type LoginRequest = z.input<typeof loginRequestSchema>;

export const sessionUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.enum(['OWNER', 'STAFF']),
  studio: z.object({ id: z.string(), name: z.string(), slug: z.string() }),
  // Phiên mở từ link xem thử: server từ chối mọi thao tác ghi.
  demo: z.literal(true).optional(),
});
export type SessionUser = z.infer<typeof sessionUserSchema>;

export const demoLoginRequestSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Link xem thử không hợp lệ'),
});
export type DemoLoginRequest = z.input<typeof demoLoginRequestSchema>;

export const forgotPasswordRequestSchema = z.object({ email });
export type ForgotPasswordRequest = z.input<typeof forgotPasswordRequestSchema>;
export const resetPasswordRequestSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Link đặt lại mật khẩu không hợp lệ'),
  password,
});
export type ResetPasswordRequest = z.input<typeof resetPasswordRequestSchema>;

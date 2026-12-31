import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET phải dài tối thiểu 32 ký tự'),
  // Giới hạn http/https: z.url() trơn coi "localhost:9100" là URL hợp lệ với scheme "localhost:".
  S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  S3_URL_STYLE: z.enum(['path', 'virtual']).optional(),
  S3_CORS_ORIGIN: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin).optional(),
  S3_CORS_ORIGINS: z.string().transform((value) => value.split(',').map((origin) => origin.trim()))
    .pipe(z.array(z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin)).min(1)).optional(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(3),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  // Tắt trước khi khôi phục DB hoặc đổi bucket: job so kho ảnh với DB nên DB cũ hơn kho sẽ làm mất ảnh thật.
  STORAGE_CLEANUP_ENABLED: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  // Một lượt tìm thấy nhiều file mồ côi hơn số này thì dừng, vì thường là DB sai chứ không phải rác thật.
  STORAGE_ORPHAN_MAX_DELETE: z.coerce.number().int().min(1).default(500),
  // false khi có tiến trình worker riêng (npm run start:worker). Không có worker mà đặt false thì job nền không chạy.
  BACKGROUND_JOBS_IN_WEB: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  GOOGLE_DRIVE_API_KEY: z.string().trim().transform((key) => key || undefined).optional(),
  RESEND_API_KEY: z.string().trim().min(1).optional(),
  ALBUM_EMAIL_FROM: z.string().trim().min(1).optional(),
  ALBUM_EMAIL_ORIGIN: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin).optional(),
  AUTH_EMAIL_FROM: z.string().trim().min(1).optional(),
  AUTH_EMAIL_ORIGIN: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin).optional(),
  // Link xem thử studio (chỉ đọc). Đổi hoặc bỏ token là thu hồi link và mọi phiên xem thử đang mở.
  DEMO_LOGIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email()).optional(),
  DEMO_LOGIN_TOKEN: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Cần 43 ký tự base64url').optional(),
  ALBUM_EMAIL_CRON_SECRET: z.string().min(32).optional(),
  // Số proxy tin cậy đứng trước API (load balancer, CDN). 0 = lấy IP kết nối trực tiếp.
  // Đặt sai thì khách có thể giả IP qua X-Forwarded-For để né khoá PIN.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
}).refine((env) => {
  const album = [env.ALBUM_EMAIL_FROM, env.ALBUM_EMAIL_ORIGIN];
  return album.every((field) => field === undefined) || Boolean(env.RESEND_API_KEY && album.every(Boolean));
}, { path: ['ALBUM_EMAIL_FROM'], message: 'Cần cấu hình cùng RESEND_API_KEY và ALBUM_EMAIL_ORIGIN' }).refine((env) => {
  const auth = [env.AUTH_EMAIL_FROM, env.AUTH_EMAIL_ORIGIN];
  return auth.every((field) => field === undefined) || Boolean(env.RESEND_API_KEY && auth.every(Boolean));
}, { path: ['AUTH_EMAIL_FROM'], message: 'Cần cấu hình cùng RESEND_API_KEY và AUTH_EMAIL_ORIGIN' }).refine((env) => {
  return env.NODE_ENV !== 'production' || !env.AUTH_EMAIL_ORIGIN || env.AUTH_EMAIL_ORIGIN.startsWith('https://');
}, { path: ['AUTH_EMAIL_ORIGIN'], message: 'Email khôi phục tài khoản production phải dùng HTTPS' }).refine((env) => {
  return Boolean(env.DEMO_LOGIN_EMAIL) === Boolean(env.DEMO_LOGIN_TOKEN);
}, { path: ['DEMO_LOGIN_TOKEN'], message: 'Cần cấu hình cùng DEMO_LOGIN_EMAIL' });

export type Env = z.infer<typeof envSchema>;

// Fail ngay lúc khởi động thay vì lỗi ở request đầu tiên chạm tới biến thiếu.
// Thông báo chỉ nêu tên biến, không in giá trị.
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Cấu hình môi trường không hợp lệ: ${fields}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');

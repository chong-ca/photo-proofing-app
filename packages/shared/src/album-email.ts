import { z } from 'zod';

export const albumEmailSignupSchema = z.object({
  email: z.email('Email không hợp lệ').max(254).toLowerCase(),
});
export const albumEmailActionSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[\w-]{43}$/, 'Liên kết email không hợp lệ'),
});
export const albumEmailConfirmationSchema = z.object({ albumPath: z.string().startsWith('/a/') });

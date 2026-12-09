import { z } from 'zod';
import { publicPlanSchema } from './admin.js';

export const bankTransferSettingsSchema = z.object({
  bankName: z.string().trim().min(1, 'Nhập tên ngân hàng').max(100),
  accountNumber: z.string().trim().regex(/^\d{4,30}$/, 'Số tài khoản phải gồm 4–30 chữ số'),
  accountHolder: z.string().trim().min(1, 'Nhập tên chủ tài khoản').max(100),
});
export type BankTransferSettings = z.infer<typeof bankTransferSettingsSchema>;

export const transferStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED']);
export const transferOrderSchema = z.object({
  id: z.uuid(),
  planName: z.string(),
  amountVnd: z.number().int().positive(),
  reference: z.string(),
  bank: bankTransferSettingsSchema,
  status: transferStatusSchema,
  createdAt: z.iso.datetime(),
  reviewedAt: z.iso.datetime().nullable(),
  rejectionReason: z.string().nullable(),
  activatedUntil: z.iso.datetime().nullable(),
});
export type TransferOrder = z.infer<typeof transferOrderSchema>;

export const adminTransferOrderSchema = transferOrderSchema.extend({
  studio: z.object({ name: z.string(), slug: z.string() }),
  reviewerEmail: z.string().nullable(),
});
export type AdminTransferOrder = z.infer<typeof adminTransferOrderSchema>;

export const studioBillingSchema = z.object({
  currentPlan: publicPlanSchema.nullable(),
  planExpiresAt: z.iso.datetime().nullable(),
  albumsThisMonth: z.number().int().nonnegative(),
  plans: z.array(publicPlanSchema),
  transferAvailable: z.boolean(),
  orders: z.array(transferOrderSchema),
});
export type StudioBilling = z.infer<typeof studioBillingSchema>;

export const createTransferRequestSchema = z.object({
  requestId: z.uuid(),
  planCode: z.string().min(1).max(40),
  priceVnd: z.number().int().positive().max(2_147_483_647),
});
export type CreateTransferRequest = z.infer<typeof createTransferRequestSchema>;

export const reviewTransferRequestSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('APPROVED') }),
  z.object({
    status: z.literal('REJECTED'),
    reason: z.string().trim().min(1, 'Nhập lý do từ chối').max(300, 'Lý do tối đa 300 ký tự'),
  }),
]);
export type ReviewTransferRequest = z.infer<typeof reviewTransferRequestSchema>;

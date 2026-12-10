import { z } from 'zod';

export const MAX_ALBUM_PHOTO_QUOTA = 10_000;
export const MAX_EXTRA_PHOTO_QUOTE_VND = 1_000_000_000;

export const extraPhotoRequestSchema = z.object({
  id: z.uuid(),
  status: z.enum(['PENDING', 'QUOTED', 'APPROVED', 'DECLINED', 'CANCELLED']),
  quantity: z.int().positive(),
  amount: z.int().nonnegative().nullable(),
});
export type ExtraPhotoRequest = z.infer<typeof extraPhotoRequestSchema>;

const quoteAmount = z.int().min(0).max(MAX_EXTRA_PHOTO_QUOTE_VND);

export const extraPhotoDecisionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('quote'), amount: quoteAmount }),
  z.object({ action: z.literal('approve'), amount: quoteAmount }),
  z.object({ action: z.literal('decline') }),
]);
export type ExtraPhotoDecision = z.infer<typeof extraPhotoDecisionSchema>;

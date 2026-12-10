import { z } from 'zod';

export const MAX_ALBUM_PHOTO_QUOTA = 10_000;

export const extraPhotoRequestSchema = z.object({
  id: z.uuid(),
  status: z.enum(['PENDING', 'APPROVED', 'DECLINED', 'CANCELLED']),
  quantity: z.int().positive(),
});
export type ExtraPhotoRequest = z.infer<typeof extraPhotoRequestSchema>;

export const extraPhotoDecisionSchema = z.object({
  action: z.enum(['approve', 'decline']),
});
export type ExtraPhotoDecision = z.infer<typeof extraPhotoDecisionSchema>;

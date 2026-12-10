import { z } from 'zod';

export const PROOF_REVIEW_NOTE_MAX = 1000;

export const proofReviewSchema = z.object({
  state: z.enum(['PENDING', 'APPROVED', 'CHANGES_REQUESTED']),
  note: z.string().nullable(),
});

export const proofReviewPreviewSchema = proofReviewSchema.extend({
  editedPhotoId: z.string(),
  previewUrl: z.string(),
});

export const proofReviewSettingsSchema = z.object({ enabled: z.boolean() });

export const sendProofReviewSchema = z.object({ editedPhotoIds: z.array(z.uuid()).min(1) });
export type SendProofReview = z.input<typeof sendProofReviewSchema>;

export const proofReviewDecisionSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('APPROVED') }),
  z.object({ state: z.literal('CHANGES_REQUESTED'), note: z.string().trim()
    .min(1, 'Nhập nội dung cần chỉnh thêm').max(PROOF_REVIEW_NOTE_MAX) }),
]);
export type ProofReviewDecision = z.input<typeof proofReviewDecisionSchema>;

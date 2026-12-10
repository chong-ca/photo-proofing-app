import { z } from 'zod';
import { extraPhotoRequestSchema, type ExtraPhotoDecision } from '@trap-anh/shared';
import { api } from './http';

const decisionResult = z.object({ request: extraPhotoRequestSchema, quota: z.number().nullable() });

export const extraPhotosApi = {
  request: (token: string) => api(`/api/public/a/${encodeURIComponent(token)}/extra-photo-request`, {
    method: 'POST', schema: extraPhotoRequestSchema,
  }),
  decide: (albumId: string, requestId: string, decision: ExtraPhotoDecision) =>
    api(`/api/albums/${albumId}/extra-photo-requests/${requestId}`, {
      method: 'PATCH', body: decision, schema: decisionResult,
    }),
};

import type { ProofReviewDecision, SendProofReview } from '@trap-anh/shared';
import { api } from './http';

const studioPath = (albumId: string) => `/api/albums/${albumId}/proof-review`;

export const proofReviewApi = {
  configure: (albumId: string, enabled: boolean) =>
    api(studioPath(albumId), { method: 'PATCH', body: { enabled } }),
  send: (albumId: string, body: SendProofReview) =>
    api(`${studioPath(albumId)}/send`, { method: 'POST', body }),
  decide: (token: string, editedPhotoId: string, body: ProofReviewDecision) =>
    api(`/api/public/a/${encodeURIComponent(token)}/proof-review/${editedPhotoId}`, { method: 'PUT', body }),
};

import {
  chooserSchema,
  commentListSchema,
  commentSchema,
  publicAlbumSchema,
  submitResponseSchema,
  type CreateCommentRequest,
  type PrintMark,
} from '@trap-anh/shared';
import { api } from './http';

const base = (token: string) => `/api/public/a/${encodeURIComponent(token)}`;

export const albumKey = (token: string) => ['public-album', token] as const;
export const commentsKey = (token: string, photoId: string) => ['public-comments', token, photoId] as const;

export const publicApi = {
  view: (token: string, signal?: AbortSignal) => api(base(token), { schema: publicAlbumSchema, signal }),
  unlock: (token: string, pin: string) => api(`${base(token)}/unlock`, { method: 'POST', body: { pin } }),
  join: (token: string, displayName?: string) =>
    api(`${base(token)}/choosers`, { method: 'POST', body: displayName === undefined ? {} : { displayName }, schema: chooserSchema }),
  rename: (token: string, displayName: string) =>
    api(`${base(token)}/choosers/me`, { method: 'PATCH', body: { displayName }, schema: chooserSchema }),
  pick: (token: string, photoId: string) => api(`${base(token)}/picks/${photoId}`, { method: 'PUT' }),
  unpick: (token: string, photoId: string) => api(`${base(token)}/picks/${photoId}`, { method: 'DELETE' }),
  markPrint: (token: string, photoId: string, mark: PrintMark) =>
    api(`${base(token)}/photos/${photoId}/print-pick`, { method: 'PUT', body: mark }),
  submit: (token: string) => api(`${base(token)}/submit`, { method: 'POST', schema: submitResponseSchema }),
  comments: (token: string, photoId: string, signal?: AbortSignal) =>
    api(`${base(token)}/photos/${photoId}/comments`, { schema: commentListSchema, signal }),
  addComment: (token: string, photoId: string, body: CreateCommentRequest) =>
    api(`${base(token)}/photos/${photoId}/comments`, { method: 'POST', body, schema: commentSchema }),
  deleteComment: (token: string, commentId: string) =>
    api(`${base(token)}/comments/${commentId}`, { method: 'DELETE' }),
  photoDownloadUrl: (token: string, photoId: string) => `${base(token)}/photos/${photoId}/download`,
  downloadUrl: (token: string, scope: 'all' | 'picked', size: 'web' | 'original' | 'edited') =>
    `${base(token)}/download?scope=${scope}&size=${size}`,
};

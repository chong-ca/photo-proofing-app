import {
  albumCoverSchema,
  albumDetailSchema,
  albumSummarySchema,
  studioCommentListSchema,
  commentSchema,
  folderSchema,
  nextAlbumCodeSchema,
  presignLogoResponseSchema,
  photoSchema,
  presignUploadResponseSchema,
  sessionUserSchema,
  studioSettingsSchema,
  tagPresetsSchema,
  type CreateAlbumRequest,
  type StudioCommentRequest,
  type UpdateCommentResolution,
  type FinalizeUploadRequest,
  type LoginRequest,
  type ForgotPasswordRequest,
  type DemoLoginRequest,
  type ResetPasswordRequest,
  type PresignLogoRequest,
  type PresignUploadRequest,
  type RegisterRequest,
  type SelectAlbumCover,
  type UpdateAlbumRequest,
  type UpdateStudioRequest,
} from '@trap-anh/shared';
import { api } from './http';

const albumList = { parse: (data: unknown) => albumSummarySchema.array().parse(data) };

export const meKey = ['studio-me'] as const;
export const albumsKey = ['studio-albums'] as const;
export const nextAlbumCodeKey = ['studio-next-album-code'] as const;
export const albumKey = (id: string) => ['studio-album', id] as const;
export const albumCommentsKey = (id: string) => ['studio-album-comments', id] as const;
export const settingsKey = ['studio-settings'] as const;
export const tagPresetsKey = ['studio-tag-presets'] as const;

const a = (id: string) => `/api/albums/${id}`;

export const studioApi = {
  me: (signal?: AbortSignal) => api('/api/auth/me', { schema: sessionUserSchema, signal }),
  login: (body: LoginRequest) => api('/api/auth/login', { method: 'POST', body, schema: sessionUserSchema }),
  register: (body: RegisterRequest) => api('/api/auth/register', { method: 'POST', body, schema: sessionUserSchema }),
  demoLogin: (body: DemoLoginRequest) => api('/api/auth/demo', { method: 'POST', body, schema: sessionUserSchema }),
  forgotPassword: (body: ForgotPasswordRequest) => api('/api/auth/forgot-password', { method: 'POST', body }),
  resetPassword: (body: ResetPasswordRequest) => api('/api/auth/reset-password', { method: 'POST', body }),
  logout: () => api('/api/auth/logout', { method: 'POST' }),

  albums: (signal?: AbortSignal) => api('/api/albums', { schema: albumList, signal }),
  album: (id: string, signal?: AbortSignal) => api(a(id), { schema: albumDetailSchema, signal }),
  nextAlbumCode: (signal?: AbortSignal) => api('/api/albums/next-code', { schema: nextAlbumCodeSchema, signal }),
  createAlbum: (body: CreateAlbumRequest) => api('/api/albums', { method: 'POST', body, schema: albumDetailSchema }),
  updateAlbum: (id: string, body: UpdateAlbumRequest) => api(a(id), { method: 'PATCH', body, schema: albumDetailSchema }),
  selectCover: (id: string, body: SelectAlbumCover) =>
    api(`${a(id)}/cover`, { method: 'PATCH', body, schema: albumCoverSchema }),
  deleteAlbum: (id: string) => api(a(id), { method: 'DELETE' }),
  transition: (id: string, action: 'send' | 'lock' | 'unlock' | 'start-editing' | 'deliver') =>
    api(`${a(id)}/${action}`, { method: 'POST', schema: albumDetailSchema }),
  createFolder: (id: string, name: string) => api(`${a(id)}/folders`, { method: 'POST', body: { name }, schema: folderSchema }),
  presign: (id: string, body: PresignUploadRequest) =>
    api(`${a(id)}/uploads`, { method: 'POST', body, schema: presignUploadResponseSchema }),
  finalize: (id: string, body: FinalizeUploadRequest) => api(`${a(id)}/photos`, { method: 'POST', body, schema: photoSchema }),
  removePhoto: (id: string, photoId: string) => api(`${a(id)}/photos/${photoId}`, { method: 'DELETE' }),

  comments: (id: string, signal?: AbortSignal) => api(`${a(id)}/comments`, { schema: studioCommentListSchema, signal }),
  addComment: (id: string, photoId: string, body: StudioCommentRequest) =>
    api(`${a(id)}/photos/${photoId}/comments`, { method: 'POST', body, schema: commentSchema }),
  setCommentResolution: (id: string, commentId: string, body: UpdateCommentResolution) =>
    api(`${a(id)}/comments/${commentId}/resolution`, { method: 'PATCH', body }),
  deleteComment: (id: string, commentId: string) => api(`${a(id)}/comments/${commentId}`, { method: 'DELETE' }),

  settings: (signal?: AbortSignal) => api('/api/studio', { schema: studioSettingsSchema, signal }),
  updateSettings: (body: UpdateStudioRequest) => api('/api/studio', { method: 'PATCH', body, schema: studioSettingsSchema }),
  presignLogo: (body: PresignLogoRequest) =>
    api('/api/studio/logo/upload', { method: 'POST', body, schema: presignLogoResponseSchema }),
  setLogo: (key: string) => api('/api/studio/logo', { method: 'PUT', body: { key }, schema: studioSettingsSchema }),
  removeLogo: () => api('/api/studio/logo', { method: 'DELETE', schema: studioSettingsSchema }),
  tagPresets: (signal?: AbortSignal) => api('/api/studio/tag-presets', { schema: tagPresetsSchema, signal }),
  saveTagPresets: (labels: string[]) =>
    api('/api/studio/tag-presets', { method: 'PUT', body: { labels }, schema: tagPresetsSchema }),
};

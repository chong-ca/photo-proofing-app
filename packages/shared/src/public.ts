import { z } from 'zod';
import { extraPhotoRequestSchema } from './extra-photos.js';
import { albumPrintCountSchema, albumStatusSchema, albumWelcomeMessageSchema, chooserSchema, coverPositionSchema, DEFAULT_COVER_POSITION, folderSchema, photoSchema } from './album.js';

export const COMMENT_BODY_MAX = 1000;
export const COMMENT_TAGS_MAX = 10;
export const DRAWING_STROKES_MAX = 50;
export const DRAWING_POINTS_PER_STROKE_MAX = 500;
export const DISPLAY_NAME_MAX = 40;

export const unlockRequestSchema = z.object({ pin: z.string().regex(/^\d{4,6}$/, 'PIN gồm 4 đến 6 chữ số') });

export const joinRequestSchema = z.object({
  displayName: z.string().trim().min(1, 'Cần nhập tên').max(DISPLAY_NAME_MAX, `Tên tối đa ${DISPLAY_NAME_MAX} ký tự`),
});

const point = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
export const drawingSchema = z
  .array(z.array(point).min(1).max(DRAWING_POINTS_PER_STROKE_MAX))
  .min(1)
  .max(DRAWING_STROKES_MAX);
export type Drawing = z.infer<typeof drawingSchema>;

const commentInput = z.object({
  body: z.string().trim().max(COMMENT_BODY_MAX, `Góp ý tối đa ${COMMENT_BODY_MAX} ký tự`)
    .transform((text) => text === '' ? undefined : text).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(COMMENT_TAGS_MAX).default([]),
  drawing: drawingSchema.optional(),
});
const hasCommentContent = (comment: z.output<typeof commentInput>) =>
  comment.body !== undefined || comment.drawing !== undefined || comment.tags.length > 0;
const missingCommentContent = { message: 'Cần nhập góp ý, chọn tag hoặc vẽ ghi chú' };

export const createCommentRequestSchema = commentInput.refine(hasCommentContent, missingCommentContent);
export type CreateCommentRequest = z.input<typeof createCommentRequestSchema>;

export const studioCommentRequestSchema = commentInput.extend({ replyToId: z.uuid().optional() })
  .refine(hasCommentContent, missingCommentContent);
export type StudioCommentRequest = z.input<typeof studioCommentRequestSchema>;

export const downloadQuerySchema = z.object({
  scope: z.enum(['all', 'picked']).default('all'),
  // edited: bản chỉnh sửa, chỉ có khi studio đã giao ảnh (DELIVERED).
  size: z.enum(['web', 'original', 'edited']).default('web'),
});

export const commentSchema = z.object({
  id: z.string(),
  photoId: z.string(),
  author: z.object({ kind: z.enum(['chooser', 'studio']), id: z.string(), name: z.string() }),
  body: z.string().nullable(),
  tags: z.array(z.string()),
  drawing: drawingSchema.nullable(),
  createdAt: z.string(),
  mine: z.boolean(),
  replyToId: z.string().nullable().optional(),
});
export type Comment = z.infer<typeof commentSchema>;
export const commentListSchema = z.array(commentSchema);

const printPhotoIds = z.array(z.uuid()).refine((ids) => new Set(ids).size === ids.length, 'Ảnh in không được trùng trong cùng một mục');
const printSelectionSchema = z.object({ gatePhotoIds: printPhotoIds, tablePhotoIds: printPhotoIds });
export type PrintSelection = z.infer<typeof printSelectionSchema>;
export const submitRequestSchema = z.object({ printSelection: printSelectionSchema.optional() }).default({});
export const printMarkSchema = z.object({ kind: z.enum(['gate', 'table']), selected: z.boolean() });
export type PrintMark = z.infer<typeof printMarkSchema>;

export const submitResponseSchema = z.object({ submittedAt: z.string(), pickedCount: z.number() });
export type SubmitResponse = z.infer<typeof submitResponseSchema>;

export const publicPhotoSchema = photoSchema.omit({ sizeBytes: true }).extend({
  pickedBy: z.array(z.string()),
  gatePrint: z.boolean().optional(),
  tablePrint: z.boolean().optional(),
  commentCount: z.number(),
  /** Chỉ có khi album đã giao (DELIVERED) và ảnh này có bản chỉnh sửa. */
  edited: z.object({ fileName: z.string(), thumbUrl: z.string(), previewUrl: z.string(), mobilePreviewUrl: z.string().optional() }).nullable(),
});
export type PublicPhoto = z.infer<typeof publicPhotoSchema>;

export const publicAlbumSchema = z.object({
  viewOnlyToken: z.string().optional(),
  welcomeMessage: albumWelcomeMessageSchema.optional(),
  extraPhotoRequest: extraPhotoRequestSchema.optional(),
  title: z.string(),
  studio: z.object({
    name: z.string(),
    phone: z.string().nullable(),
    address: z.string().nullable(),
    website: z.string().nullable(),
    email: z.string().nullable(),
    primaryColor: z.string().nullable(),
    logoUrl: z.string().nullable(),
  }),
  status: albumStatusSchema,
  quota: z.number().nullable(),
  gatePhotoCount: albumPrintCountSchema.optional(),
  tablePhotoCount: albumPrintCountSchema.optional(),
  selectionDeadline: z.string().nullable(),
  storageExpiresAt: z.string().nullable(),
  allowDownload: z.boolean(),
  emailNotificationsEnabled: z.boolean().optional(),
  coverUrl: z.string().nullable(),
  coverPosition: coverPositionSchema.default(DEFAULT_COVER_POSITION),
  /** Số ảnh khác nhau đã được ít nhất một người chọn: con số so với quota. */
  pickedCount: z.number(),
  /** Album còn nhận chọn ảnh, góp ý và chốt hay không. */
  selectionOpen: z.boolean(),
  /** Lý do khi selectionOpen = false. */
  closedReason: z.enum(['not-started', 'submitted', 'locked', 'deadline-passed', 'finished', 'view-only']).nullable(),
  folders: z.array(folderSchema),
  photos: z.array(publicPhotoSchema),
  tagPresets: z.array(z.string()),
  choosers: z.array(chooserSchema),
  me: chooserSchema.nullable(),
});
export type PublicAlbum = z.infer<typeof publicAlbumSchema>;

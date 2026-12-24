import { z } from 'zod';
import { albumPackageColorSchema } from './album-package-colors.js';
import { MAX_ALBUM_PHOTO_QUOTA, extraPhotoRequestSchema } from './extra-photos.js';

export const albumSelectionDaysSchema = z.number().int().min(1, 'Cần nhập ít nhất 1 ngày').max(365);
export const albumPrintCountSchema = z.number().int('Cần nhập số nguyên').min(0, 'Số lượng không được âm').max(2_147_483_647, 'Số lượng quá lớn');
export const albumWelcomeMessageSchema = z.string().trim().max(500, 'Lời chào tối đa 500 ký tự').nullable();
export const albumFolderNamesSchema = z.array(z.string().trim().min(1, 'Cần nhập tên thư mục').max(120))
  .max(30, 'Tối đa 30 thư mục')
  .refine((names) => new Set(names).size === names.length, 'Tên thư mục không được trùng nhau');

export const ALBUM_STATUSES = ['DRAFT', 'SENT', 'SELECTING', 'SUBMITTED', 'EDITING', 'DELIVERED'] as const;
export const albumStatusSchema = z.enum(ALBUM_STATUSES);
export type AlbumStatus = z.infer<typeof albumStatusSchema>;

const pin = z.string().regex(/^\d{4,6}$/, 'PIN gồm 4 đến 6 chữ số');

export const DEFAULT_COVER_POSITION = { x: 50, y: 50 } as const;
export const coverPositionSchema = z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) });
export type CoverPosition = z.infer<typeof coverPositionSchema>;

export const selectAlbumCoverSchema = z.object({
  coverPhotoId: z.uuid('Ảnh bìa không hợp lệ'),
  coverPosition: coverPositionSchema.optional(),
});
export type SelectAlbumCover = z.infer<typeof selectAlbumCoverSchema>;

const albumFields = {
  code: z.string().trim().min(1, 'Cần nhập mã album').max(60),
  title: z.string().trim().min(1, 'Cần nhập tên album').max(160),
  quota: z.number().int().positive().max(MAX_ALBUM_PHOTO_QUOTA).nullable(),
  selectionDeadline: z.iso.datetime({ offset: true }).nullable(),
  storageExpiresAt: z.iso.datetime({ offset: true }).nullable(),
  allowDownload: z.boolean(),
};

function deadlinesInOrder(v: {
  selectionDeadline?: string | null | undefined;
  storageExpiresAt?: string | null | undefined;
}) {
  if (!v.selectionDeadline || !v.storageExpiresAt) return true;
  return Date.parse(v.storageExpiresAt) > Date.parse(v.selectionDeadline);
}
const deadlineOrderIssue = {
  message: 'Hạn lưu trữ phải sau hạn chọn ảnh',
  path: ['storageExpiresAt'],
};

export const createAlbumRequestSchema = z
  .object({
    code: albumFields.code,
    title: albumFields.title,
    quota: albumFields.quota.default(null),
    selectionDeadline: albumFields.selectionDeadline.default(null),
    // Vắng mặt = server đặt mặc định (ngày tạo + 6 tháng); null = không hết hạn.
    storageExpiresAt: albumFields.storageExpiresAt.optional(),
    allowDownload: albumFields.allowDownload.default(true),
    pin: pin.nullable().default(null),
    welcomeMessage: albumWelcomeMessageSchema.optional(),
    folderNames: albumFolderNamesSchema.optional(),
    selectionDays: albumSelectionDaysSchema.optional(),
    albumTemplateId: z.uuid().optional(),
    gatePhotoCount: albumPrintCountSchema.optional(),
    tablePhotoCount: albumPrintCountSchema.optional(),
  })
  .refine(deadlinesInOrder, deadlineOrderIssue);
export type CreateAlbumRequest = z.input<typeof createAlbumRequestSchema>;

// PATCH: field vắng mặt = giữ nguyên, null = xoá giá trị (vd bỏ quota, bỏ PIN).
export const updateAlbumRequestSchema = z
  .object({
    code: albumFields.code,
    title: albumFields.title,
    quota: albumFields.quota,
    gatePhotoCount: albumPrintCountSchema,
    tablePhotoCount: albumPrintCountSchema,
    selectionDeadline: albumFields.selectionDeadline,
    storageExpiresAt: albumFields.storageExpiresAt,
    allowDownload: albumFields.allowDownload,
    pin: pin.nullable(),
    welcomeMessage: albumWelcomeMessageSchema,
    albumTemplateId: z.uuid().nullable(),
    // null = bỏ ảnh bìa đã chọn, quay về ảnh gốc đầu tiên theo tên.
    coverPhotoId: z.uuid('Ảnh bìa không hợp lệ').nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Không có thay đổi nào' })
  .refine(deadlinesInOrder, deadlineOrderIssue);
export type UpdateAlbumRequest = z.input<typeof updateAlbumRequestSchema>;

/** Mã gợi ý và các thiết lập có thể dùng lại từ album mới nhất. */
export const nextAlbumCodeSchema = z.object({
  code: z.string(),
  defaults: z.object({
    quota: albumFields.quota,
    selectionDeadline: albumFields.selectionDeadline,
    storageExpiresAt: albumFields.storageExpiresAt,
    allowDownload: albumFields.allowDownload,
    createdAt: z.iso.datetime({ offset: true }),
  }).optional(),
});
export type NextAlbumCode = z.infer<typeof nextAlbumCodeSchema>;

export const createFolderRequestSchema = z.object({
  name: z.string().trim().min(1, 'Cần nhập tên thư mục').max(120),
});

export const folderSchema = z.object({ id: z.string(), name: z.string(), sortOrder: z.number() });
export type Folder = z.infer<typeof folderSchema>;

export const photoSchema = z.object({
  id: z.string(),
  folderId: z.string(),
  fileName: z.string(),
  width: z.number(),
  height: z.number(),
  takenAt: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  sizeBytes: z.number(),
  kind: z.enum(['ORIGINAL', 'EDITED']),
  thumbUrl: z.string(),
  previewUrl: z.string(),
  mobilePreviewUrl: z.string().optional(),
});
export type Photo = z.infer<typeof photoSchema>;

export const albumSummarySchema = z.object({
  id: z.string(),
  code: z.string(),
  title: z.string(),
  status: albumStatusSchema,
  quota: z.number().nullable(),
  albumPackage: z.object({
    id: z.uuid(),
    name: z.string(),
    color: albumPackageColorSchema,
    quota: albumFields.quota,
    customized: z.boolean(),
  }).nullable().optional(),
  selectionDeadline: z.string().nullable(),
  storageExpiresAt: z.string().nullable(),
  storageCleanup: z.discriminatedUnion('state', [
    z.object({ state: z.literal('scheduled'), eligibleAt: z.string() }),
    z.object({ state: z.literal('in-progress') }),
    z.object({ state: z.literal('purged'), purgedAt: z.string() }),
  ]).nullable().default(null),
  allowDownload: z.boolean(),
  hasPin: z.boolean(),
  /** PIN để studio xem lại gửi khách. null khi không có PIN hoặc album cũ chỉ còn hash. Không có trong API khách. */
  pin: z.string().nullable(),
  /** Studio khoá tạm (hoặc khách đã chốt). */
  lockedAt: z.string().nullable(),
  publicToken: z.string(),
  /** Số ảnh gốc (không tính bản chỉnh sửa). */
  photoCount: z.number(),
  /** Số ảnh gốc được ít nhất một người chọn. */
  pickedCount: z.number(),
  editedCount: z.number(),
  coverPhotoId: z.string().nullable(),
  coverUrl: z.string().nullable(),
  coverPosition: coverPositionSchema.default(DEFAULT_COVER_POSITION),
  submittedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type AlbumSummary = z.infer<typeof albumSummarySchema>;

export const albumCoverSchema = albumSummarySchema.pick({ coverPhotoId: true, coverUrl: true, coverPosition: true });
export type AlbumCover = z.infer<typeof albumCoverSchema>;

export const chooserSchema = z.object({ id: z.string(), displayName: z.string() });
export type Chooser = z.infer<typeof chooserSchema>;

/** Bản chỉnh sửa ghép với một ảnh gốc (cùng tên, khác đuôi file cũng được). */
export const editedVersionSchema = z.object({
  id: z.string(),
  fileName: z.string(),
  thumbUrl: z.string(),
  previewUrl: z.string(),
  mobilePreviewUrl: z.string().optional(),
});
export type EditedVersion = z.infer<typeof editedVersionSchema>;

export const studioPhotoSchema = photoSchema.extend({
  thumbUrl: z.string().nullable(),
  previewUrl: z.string().nullable(),
  pickedBy: z.array(z.string()),
  gatePrint: z.boolean().optional(),
  tablePrint: z.boolean().optional(),
  commentCount: z.number(),
  edited: editedVersionSchema.extend({ thumbUrl: z.string().nullable(), previewUrl: z.string().nullable() }).nullable(),
});
export type StudioPhoto = z.infer<typeof studioPhotoSchema>;

export const albumDetailSchema = albumSummarySchema.extend({
  gatePhotoCount: albumPrintCountSchema.default(0),
  tablePhotoCount: albumPrintCountSchema.default(0),
  welcomeMessage: albumWelcomeMessageSchema.optional(),
  extraPhotoRequest: extraPhotoRequestSchema.optional(),
  folders: z.array(folderSchema),
  /** Chỉ ảnh gốc; bản chỉnh sửa nằm trong `edited` của ảnh gốc tương ứng. */
  photos: z.array(studioPhotoSchema),
  choosers: z.array(chooserSchema),
});
export type AlbumDetail = z.infer<typeof albumDetailSchema>;

import { z } from 'zod';

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
// Kho chỉ giữ bản đủ nét để xem và tải về. Studio tự giữ file gốc để in.
export const MAX_PHOTO_EDGE = 3000;
export const PHOTO_JPEG_QUALITY = 85;
export const MAX_FILES_PER_PRESIGN = 100;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] as const;
export const ALLOWED_IMAGE_TYPES_MESSAGE = 'Chỉ nhận ảnh JPEG, PNG, WebP hoặc HEIC/HEIF';

// Tên file đi thẳng vào danh sách xuất cho Lightroom: chặn ký tự đường dẫn và ký tự điều khiển.
export const uploadFileNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine((v) => !/[/\\]/.test(v) && !/\p{Cc}/u.test(v), 'Tên file không hợp lệ');

export const PHOTO_KINDS = ['ORIGINAL', 'EDITED'] as const;
const photoKind = z.enum(PHOTO_KINDS).default('ORIGINAL');
export const EDITED_MATCH_REQUIRED = 'EDITED_MATCH_REQUIRED';

function fileNameStem(fileName: string): string {
  return fileName.trim().replace(/\.[^.]+$/, '');
}

export function uploadNameStem(fileName: string): string {
  return fileNameStem(fileName).toLowerCase();
}

/** Ưu tiên tên đầy đủ. Chỉ thử bỏ hậu tố khi không có ảnh gốc cùng tên. */
export function editedNameStems(fileName: string): readonly [exact: string, fallback?: string] {
  const exact = fileNameStem(fileName);
  const fallback = exact.replace(/-(?:edit|final)$/i, '');
  return fallback && fallback !== exact ? [exact, fallback] : [exact];
}
// Bản chỉnh sửa tự ghép với ảnh gốc cùng tên nên không bắt chọn thư mục;
// folderId chỉ dùng để phân xử khi nhiều thư mục có ảnh gốc trùng tên.
const needsFolder = {
  check: (v: { kind: 'ORIGINAL' | 'EDITED'; folderId?: string | undefined }) => v.kind === 'EDITED' || v.folderId !== undefined,
  issue: { message: 'Cần chọn thư mục', path: ['folderId'] },
};

export const presignUploadRequestSchema = z
  .object({
    kind: photoKind,
    folderId: z.uuid().optional(),
    files: z
      .array(
        z.object({
          fileName: uploadFileNameSchema,
          contentType: z.enum(ALLOWED_IMAGE_TYPES, ALLOWED_IMAGE_TYPES_MESSAGE),
          sizeBytes: z.number().int().positive('File rỗng').max(MAX_UPLOAD_BYTES, 'Ảnh vượt quá 50MB'),
        }),
      )
      .min(1)
      .max(MAX_FILES_PER_PRESIGN, `Tối đa ${MAX_FILES_PER_PRESIGN} ảnh mỗi lượt`),
  })
  .refine(needsFolder.check, needsFolder.issue);
export type PresignUploadRequest = z.input<typeof presignUploadRequestSchema>;

export const presignUploadResponseSchema = z.object({
  uploads: z.array(z.object({ fileName: z.string(), key: z.string(), url: z.string() })),
});
export type PresignUploadResponse = z.infer<typeof presignUploadResponseSchema>;

export const finalizeUploadRequestSchema = z
  .object({
    kind: photoKind,
    folderId: z.uuid().optional(),
    key: z.string().min(1).max(512),
    fileName: uploadFileNameSchema,
    originalPhotoId: z.uuid().optional(),
  })
  .refine((v) => v.originalPhotoId === undefined || v.kind === 'EDITED', {
    message: 'Chỉ bản chỉnh sửa mới được ghép với ảnh gốc',
    path: ['originalPhotoId'],
  })
  .refine(needsFolder.check, needsFolder.issue);
export type FinalizeUploadRequest = z.input<typeof finalizeUploadRequestSchema>;

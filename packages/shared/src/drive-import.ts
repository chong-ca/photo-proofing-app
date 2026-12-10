import { z } from 'zod';

export const driveImportRequestSchema = z.object({
  url: z.string().trim().min(1, 'Cần nhập link Google Drive').max(2048, 'Link quá dài'),
  folderId: z.uuid('Cần chọn thư mục đích'),
});
export type DriveImportRequest = z.infer<typeof driveImportRequestSchema>;

export const driveImportJobSchema = z.object({
  id: z.uuid(),
  folderId: z.uuid(),
  sourceName: z.string(),
  status: z.enum(['PREVIEW', 'RUNNING', 'DONE']),
  items: z.array(z.object({
    id: z.uuid(),
    fileName: z.string(),
    status: z.enum(['PENDING', 'IMPORTED', 'SKIPPED', 'FAILED']),
    message: z.string().nullable(),
  })),
});
export type DriveImportJob = z.infer<typeof driveImportJobSchema>;

export const driveImportStatusSchema = z.object({
  enabled: z.boolean(),
  job: driveImportJobSchema.nullable(),
});

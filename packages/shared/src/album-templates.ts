import { z } from 'zod';
import { albumFolderNamesSchema, albumSelectionDaysSchema, albumWelcomeMessageSchema } from './album.js';
import { endOfVnDay, vnDate } from './album-dates.js';

export const albumTemplateInputSchema = z.object({
  name: z.string().trim().min(1, 'Cần nhập tên mẫu').max(80),
  quota: z.number().int().min(1, 'Cần nhập ít nhất 1 ảnh').max(10_000).nullable(),
  selectionDays: albumSelectionDaysSchema.nullable(),
  welcomeMessage: albumWelcomeMessageSchema,
  folderNames: albumFolderNamesSchema,
});
export type AlbumTemplateInput = z.infer<typeof albumTemplateInputSchema>;

export const albumTemplateSchema = albumTemplateInputSchema.extend({ id: z.uuid() });
export type AlbumTemplate = z.infer<typeof albumTemplateSchema>;

export function templateSelectionDeadline(createdAt: Date, selectionDays: number | null): string | null {
  if (selectionDays === null) return null;
  const date = vnDate(createdAt);
  return endOfVnDay({ ...date, day: date.day + selectionDays }).toISOString();
}

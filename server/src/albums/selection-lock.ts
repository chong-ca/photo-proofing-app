import { NotFoundException } from '@nestjs/common';
import { Prisma, type Album } from '../generated/prisma/client.js';

export async function lockSelectionAlbum(tx: Prisma.TransactionClient, albumId: string, studioId?: string) {
  const studio = studioId ? Prisma.sql`AND studio_id = ${studioId}::uuid` : Prisma.empty;
  const [album] = await tx.$queryRaw<Pick<Album,
    'id' | 'status' | 'quota' | 'gatePhotoCount' | 'tablePhotoCount' | 'lockedAt' | 'selectionDeadline' | 'storageExpiresAt' | 'filesPurgeStartedAt'
  >[]>`
    SELECT id, status::text AS status, quota,
      gate_photo_count AS "gatePhotoCount", table_photo_count AS "tablePhotoCount",
      locked_at AS "lockedAt", selection_deadline AS "selectionDeadline",
      storage_expires_at AS "storageExpiresAt", files_purge_started_at AS "filesPurgeStartedAt"
    FROM album WHERE id = ${albumId}::uuid ${studio} FOR UPDATE`;
  if (!album) throw new NotFoundException('Không tìm thấy album');
  return album;
}

/** Số ảnh khác nhau mà ít nhất một người trong album đã chọn. */
export async function countPicked(tx: Prisma.TransactionClient, albumId: string): Promise<number> {
  const [row] = await tx.$queryRaw<{ count: number }[]>`
    SELECT count(DISTINCT p.photo_id)::int AS count
    FROM pick p JOIN chooser c ON c.id = p.chooser_id
    WHERE c.album_id = ${albumId}::uuid`;
  return row?.count ?? 0;
}

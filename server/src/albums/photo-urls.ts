import { DEFAULT_COVER_POSITION, type CoverPosition } from '@trap-anh/shared';
import type { Album } from '../generated/prisma/client.js';
import type { StorageService } from '../storage/storage.service.js';
import { thumbKey } from '../storage/storage-keys.js';

export async function photoUrls(
  storage: StorageService,
  albumId: string,
  photoId: string,
): Promise<{ thumbUrl: string; previewUrl: string }> {
  const [thumbUrl, previewUrl] = await Promise.all([
    storage.presignGet(thumbKey(albumId, photoId, 480)),
    storage.presignGet(thumbKey(albumId, photoId, 1600)),
  ]);
  return { thumbUrl, previewUrl };
}

export function coverUrl(
  storage: StorageService,
  album: { id: string; coverPhotoId: string | null },
  firstPhotoId: string | null = null,
): Promise<string | null> {
  const photoId = album.coverPhotoId ?? firstPhotoId;
  return photoId ? storage.presignGet(thumbKey(album.id, photoId, 1600)) : Promise.resolve(null);
}

export function coverPosition(album: Pick<Album, 'coverPhotoId' | 'coverPositionX' | 'coverPositionY'>): CoverPosition {
  return album.coverPhotoId ? { x: album.coverPositionX, y: album.coverPositionY } : DEFAULT_COVER_POSITION;
}

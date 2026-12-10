import { DEFAULT_COVER_POSITION, type CoverPosition } from '@trap-anh/shared';
import type { Album, Photo } from '../generated/prisma/client.js';
import type { StorageService } from '../storage/storage.service.js';
import { MOBILE_PREVIEW_WIDTH, thumbKey } from '../storage/storage-keys.js';

export async function photoUrls(
  storage: StorageService,
  albumId: string,
  photo: Pick<Photo, 'id' | 'hasMobilePreview'>,
): Promise<{ thumbUrl: string; previewUrl: string; mobilePreviewUrl?: string }> {
  const [thumbUrl, previewUrl, mobilePreviewUrl] = await Promise.all([
    storage.presignGet(thumbKey(albumId, photo.id, 480)),
    storage.presignGet(thumbKey(albumId, photo.id, 1600)),
    photo.hasMobilePreview ? storage.presignGet(thumbKey(albumId, photo.id, MOBILE_PREVIEW_WIDTH)) : undefined,
  ]);
  return { thumbUrl, previewUrl, ...(mobilePreviewUrl ? { mobilePreviewUrl } : {}) };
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

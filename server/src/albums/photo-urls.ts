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

export function coverUrl(storage: StorageService, albumId: string, coverPhotoId: string | null): Promise<string | null> {
  return coverPhotoId ? storage.presignGet(thumbKey(albumId, coverPhotoId, 1600)) : Promise.resolve(null);
}

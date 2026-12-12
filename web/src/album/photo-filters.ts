import type { PublicPhoto } from '@trap-anh/shared';
import { sortPhotos, type SortOrder } from '../ui/photo/sort-photos';
import { isPrintPhoto } from './print-photos';

export type PickFilter = 'all' | 'picked' | 'mine' | 'unpicked' | 'commented' | 'prints';

export interface PhotoQuery {
  pick: PickFilter;
  folderId: string | null;
  sort: SortOrder;
}

export const DEFAULT_QUERY: PhotoQuery = { pick: 'all', folderId: null, sort: 'oldest' };

export function applyPhotoQuery(photos: PublicPhoto[], q: PhotoQuery, meId: string | null): PublicPhoto[] {
  const kept = photos.filter((p) => {
    if (q.folderId !== null && p.folderId !== q.folderId) return false;
    switch (q.pick) {
      case 'picked':
        return p.pickedBy.length > 0;
      case 'mine':
        return meId !== null && p.pickedBy.includes(meId);
      case 'unpicked':
        return p.pickedBy.length === 0;
      case 'commented':
        return p.commentCount > 0;
      case 'prints':
        return isPrintPhoto(p);
      case 'all':
        return true;
    }
  });
  return sortPhotos(kept, q.sort);
}

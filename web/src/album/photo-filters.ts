import type { PublicPhoto } from '@proofing/shared';

export type PickFilter = 'all' | 'picked' | 'mine' | 'unpicked' | 'commented';
export type SortOrder = 'taken' | 'name';

export interface PhotoQuery {
  pick: PickFilter;
  folderId: string | null;
  sort: SortOrder;
}

export const DEFAULT_QUERY: PhotoQuery = { pick: 'all', folderId: null, sort: 'taken' };

const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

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
      case 'all':
        return true;
    }
  });
  return kept.sort(q.sort === 'name' ? byName : byTakenAt);
}

function byName(a: PublicPhoto, b: PublicPhoto): number {
  return collator.compare(a.fileName, b.fileName);
}

// Ảnh không có giờ chụp (ảnh scan, ảnh đã xoá EXIF) xếp cuối, giữa chúng thì theo tên.
function byTakenAt(a: PublicPhoto, b: PublicPhoto): number {
  if (a.takenAt === b.takenAt) return byName(a, b);
  if (a.takenAt === null) return 1;
  if (b.takenAt === null) return -1;
  return Date.parse(a.takenAt) - Date.parse(b.takenAt) || byName(a, b);
}

export type SortOrder = 'newest' | 'oldest' | 'name-asc' | 'name-desc';

interface SortablePhoto {
  fileName: string;
  takenAt: string | null;
}

const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

const photoComparators: Record<SortOrder, (a: SortablePhoto, b: SortablePhoto) => number> = {
  newest: (a, b) => byTakenAt(a, b, -1),
  oldest: byTakenAt,
  'name-asc': byName,
  'name-desc': (a, b) => byName(b, a),
};

export function sortPhotos<T extends SortablePhoto>(photos: readonly T[], order: SortOrder): T[] {
  return [...photos].sort(photoComparators[order]);
}

function byName(a: SortablePhoto, b: SortablePhoto): number {
  return collator.compare(a.fileName, b.fileName);
}

// Ảnh không có giờ chụp xếp cuối ở cả hai chiều, giữa chúng thì theo tên.
function byTakenAt(a: SortablePhoto, b: SortablePhoto, direction: 1 | -1 = 1): number {
  if (a.takenAt === b.takenAt) return byName(a, b);
  if (a.takenAt === null) return 1;
  if (b.takenAt === null) return -1;
  return direction * (Date.parse(a.takenAt) - Date.parse(b.takenAt)) || byName(a, b);
}

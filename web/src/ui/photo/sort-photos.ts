export type SortOrder = 'newest' | 'oldest' | 'name-asc' | 'name-desc';

interface SortablePhoto {
  fileName: string;
  takenAt: string | null;
  createdAt: string;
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

// Thiếu EXIF thì dùng thời điểm ảnh được lưu vào hệ thống; cùng thời điểm xếp theo tên.
function byTakenAt(a: SortablePhoto, b: SortablePhoto, direction: 1 | -1 = 1): number {
  const time = (photo: SortablePhoto) => {
    const taken = Date.parse(photo.takenAt ?? '');
    return Number.isFinite(taken) ? taken : Date.parse(photo.createdAt);
  };
  return direction * (time(a) - time(b)) || byName(a, b);
}

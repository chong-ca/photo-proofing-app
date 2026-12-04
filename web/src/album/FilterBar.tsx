import type { PublicAlbum } from '@proofing/shared';
import type { PhotoQuery, PickFilter, SortOrder } from './photo-filters';

const PICK_LABELS: Record<PickFilter, string> = {
  all: 'Tất cả',
  picked: 'Đã chọn',
  mine: 'Tôi chọn',
  unpicked: 'Chưa chọn',
  commented: 'Có góp ý',
};

export function FilterBar({
  album,
  query,
  onChange,
  visibleCount,
}: {
  album: PublicAlbum;
  query: PhotoQuery;
  onChange: (q: PhotoQuery) => void;
  visibleCount: number;
}) {
  const meId = album.me?.id;
  const counts: Record<PickFilter, number> = {
    all: album.photos.length,
    picked: album.photos.filter((p) => p.pickedBy.length > 0).length,
    mine: meId ? album.photos.filter((p) => p.pickedBy.includes(meId)).length : 0,
    unpicked: album.photos.filter((p) => p.pickedBy.length === 0).length,
    commented: album.photos.filter((p) => p.commentCount > 0).length,
  };
  const filters = (Object.keys(PICK_LABELS) as PickFilter[]).filter((f) => f !== 'mine' || meId);

  return (
    <div className="sticky top-0 z-20 border-b border-neutral-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-2">
        <div role="group" aria-label="Lọc ảnh" className="-mx-1 flex gap-1 overflow-x-auto px-1">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={query.pick === f}
              onClick={() => onChange({ ...query, pick: f })}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${
                query.pick === f ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              {PICK_LABELS[f]} <span className="opacity-70">{counts[f]}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {album.folders.length > 1 && (
            <select
              aria-label="Thư mục"
              className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm"
              value={query.folderId ?? ''}
              onChange={(e) => onChange({ ...query, folderId: e.target.value || null })}
            >
              <option value="">Mọi thư mục</option>
              {album.folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Sắp xếp"
            className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm"
            value={query.sort}
            onChange={(e) => onChange({ ...query, sort: e.target.value as SortOrder })}
          >
            <option value="taken">Theo giờ chụp</option>
            <option value="name">Theo tên file</option>
          </select>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        Đang hiện {visibleCount} ảnh
      </p>
    </div>
  );
}

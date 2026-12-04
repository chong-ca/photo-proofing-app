import type { PublicAlbum } from '@proofing/shared';
import { chip } from '../ui/button';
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
    <div className="sticky top-0 z-20 bg-white/80 backdrop-blur-xl">
      {/* Một dòng trên mọi màn hình: chip lọc cuộn ngang, ô chọn giữ cố định bên phải để thanh dính không che nhiều ảnh. */}
      <div className="mx-auto flex max-w-[1600px] items-center gap-2 px-3 py-2.5 sm:px-4 sm:py-3">
        <div
          role="group"
          aria-label="Lọc ảnh"
          className="-my-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1 [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] [scrollbar-width:none] sm:[mask-image:none]"
        >
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={query.pick === f}
              onClick={() => onChange({ ...query, pick: f })}
              className={chip(query.pick === f)}
            >
              {PICK_LABELS[f]} <span className="text-xs opacity-60">{counts[f]}</span>
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {album.folders.length > 1 && (
            <select
              aria-label="Thư mục"
              className={`${selectClass} max-w-28 truncate sm:max-w-none`}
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
            className={selectClass}
            value={query.sort}
            onChange={(e) => onChange({ ...query, sort: e.target.value as SortOrder })}
          >
            <option value="taken">Giờ chụp</option>
            <option value="name">Tên file</option>
          </select>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        Đang hiện {visibleCount} ảnh
      </p>
    </div>
  );
}

const selectClass =
  'cursor-pointer rounded-full border-0 bg-neutral-100 py-1.5 pl-3 pr-2 text-sm font-medium text-neutral-700 outline-none transition hover:bg-neutral-200';

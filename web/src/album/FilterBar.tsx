import type { PublicAlbum } from '@trap-anh/shared';
import type { ComponentType, SVGProps } from 'react';
import { chip } from '../ui/button';
import { Dropdown } from '../ui/Dropdown';
import { showAlbumFolders } from '../album-folders';
import { ChatIcon, FolderIcon, GridIcon, HeartIcon, SortIcon, UserIcon } from '../ui/icons';
import type { PhotoQuery, PickFilter, SortOrder } from './photo-filters';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const FilledHeart = (p: SVGProps<SVGSVGElement>) => <HeartIcon filled {...p} />;

const PICK_ICONS: Record<PickFilter, Icon> = {
  all: GridIcon,
  picked: FilledHeart,
  mine: UserIcon,
  unpicked: HeartIcon,
  commented: ChatIcon,
};

const PICK_LABELS: Record<PickFilter, string> = {
  all: 'Tất cả',
  picked: 'Đã chọn',
  mine: 'Tôi chọn',
  unpicked: 'Chưa chọn',
  commented: 'Có góp ý',
};

const SORT_OPTIONS = [
  { value: 'taken', label: 'Giờ chụp' },
  { value: 'name', label: 'Tên file' },
] as const;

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
  const filters: PickFilter[] = album.closedReason === 'view-only'
    ? ['all']
    : (Object.keys(PICK_LABELS) as PickFilter[]).filter((f) => f !== 'mine' || meId);

  return (
    // Dính ngay dưới thanh trên cùng (h-14).
    <div className="sticky top-14 z-20 bg-white/80 backdrop-blur-xl">
      <div className="flex flex-col gap-2 px-4 py-2.5 md:flex-row md:items-center md:py-3">
        <div
          role="group"
          aria-label="Lọc ảnh"
          className="flex min-w-0 flex-wrap gap-1.5 md:-my-1 md:flex-1 md:flex-nowrap md:overflow-x-auto md:py-1 md:[scrollbar-width:none]"
        >
          {filters.map((f) => {
            const FilterIcon = PICK_ICONS[f];
            return (
              <button
                key={f}
                type="button"
                aria-pressed={query.pick === f}
                onClick={() => onChange({ ...query, pick: f })}
                className={`${chip(query.pick === f)} max-md:min-h-9 max-md:px-2.5 max-md:text-xs`}
              >
                <FilterIcon width={15} height={15} className={f === 'picked' ? 'text-rose-500' : ''} />
                {PICK_LABELS[f]} <span className="text-xs opacity-60">{counts[f]}</span>
              </button>
            );
          })}
        </div>
        <div className="flex min-w-0 items-center gap-1.5 md:shrink-0 md:gap-2">
          {showAlbumFolders && album.folders.length > 1 && (
            <Dropdown
              label="Thư mục"
              compact
              className="w-40 md:w-48"
              leadingIcon={<FolderIcon width={15} height={15} className="shrink-0 text-neutral-500" />}
              value={query.folderId ?? ''}
              options={[{ value: '', label: 'Tất cả' }, ...album.folders.map((folder) => ({ value: folder.id, label: folder.name }))]}
              onChange={(value) => onChange({ ...query, folderId: value || null })}
            />
          )}
          <Dropdown<SortOrder>
            label="Sắp xếp"
            compact
            className="w-32 shrink-0"
            leadingIcon={<SortIcon width={15} height={15} className="shrink-0 text-neutral-500" />}
            value={query.sort}
            options={SORT_OPTIONS}
            onChange={(sort) => onChange({ ...query, sort })}
          />
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        Đang hiện {visibleCount} ảnh
      </p>
    </div>
  );
}

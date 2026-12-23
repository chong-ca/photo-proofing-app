import type { PublicAlbum } from '@trap-anh/shared';
import type { ComponentType, SVGProps } from 'react';
import { chip } from '../ui/button';
import { Dropdown } from '../ui/Dropdown';
import { showAlbumFolders } from '../album-folders';
import { ChatIcon, FolderIcon, GridIcon, HeartIcon, ImageIcon, UserIcon } from '../ui/icons';
import { PhotoSort } from '../ui/photo/PhotoSort';
import type { PhotoQuery, PickFilter } from './photo-filters';
import { isPrintPhoto, printOptions } from './print-photos';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const FilledHeart = (p: SVGProps<SVGSVGElement>) => <HeartIcon filled {...p} />;

interface FilterOption {
  value: PickFilter;
  label: string;
  icon: Icon;
  count: number;
}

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
  const filters: FilterOption[] = [{ value: 'all', label: 'Tất cả', icon: GridIcon, count: album.photos.length }];
  if (album.closedReason !== 'view-only') {
    filters.push({ value: 'picked', label: 'Đã chọn', icon: FilledHeart, count: album.pickedCount });
    if (meId) {
      filters.push({ value: 'mine', label: 'Tôi chọn', icon: UserIcon, count: album.photos.filter((p) => p.pickedBy.includes(meId)).length });
    }
    filters.push(
      { value: 'unpicked', label: 'Chưa chọn', icon: HeartIcon, count: album.photos.length - album.pickedCount },
      { value: 'commented', label: 'Có góp ý', icon: ChatIcon, count: album.photos.filter((p) => p.commentCount > 0).length },
    );
    const printCount = album.photos.filter(isPrintPhoto).length;
    if (printCount > 0 || printOptions.some(({ limit }) => (album[limit] ?? 0) > 0) || query.pick === 'prints') {
      filters.push({ value: 'prints', label: 'Ảnh in', icon: ImageIcon, count: printCount });
    }
  }

  return (
    // Dính ngay dưới thanh trên cùng (h-14).
    <div className="sticky top-14 z-20 bg-surface/80 backdrop-blur-xl">
      <div className="flex flex-col gap-2 px-4 py-2.5 md:flex-row md:items-center md:py-3">
        <div
          role="group"
          aria-label="Lọc ảnh"
          data-album-guide="filters"
          className="flex min-w-0 flex-wrap gap-1.5 md:flex-1"
        >
          {filters.map(({ value, label, icon: FilterIcon, count }) => {
            const active = query.pick === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...query, pick: value })}
                className={`${chip(active)} max-md:min-h-9 max-md:px-2.5 max-md:text-xs`}
              >
                <FilterIcon width={15} height={15} className={value === 'picked' && !active ? 'text-rose-500' : ''} />
                {label} <span className="text-xs opacity-60">{count}</span>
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
          <PhotoSort value={query.sort} onChange={(sort) => onChange({ ...query, sort })} />
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        Đang hiện {visibleCount} ảnh
      </p>
    </div>
  );
}

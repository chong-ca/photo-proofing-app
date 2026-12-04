import type { PublicAlbum, PublicPhoto } from '@proofing/shared';
import { ChatIcon, CheckIcon } from '../ui/icons';

export function PhotoGrid({
  album,
  photos,
  onOpen,
  onTogglePick,
}: {
  album: PublicAlbum;
  photos: PublicPhoto[];
  onOpen: (photoId: string) => void;
  onTogglePick: (photoId: string) => void;
}) {
  if (photos.length === 0) {
    return <p className="px-4 py-16 text-center text-sm text-neutral-500">Không có ảnh nào khớp bộ lọc.</p>;
  }
  const names = new Map(album.choosers.map((c) => [c.id, c.displayName]));
  const meId = album.me?.id ?? null;

  return (
    <ul className="mx-auto grid max-w-6xl grid-cols-3 gap-1 p-1 sm:grid-cols-4 sm:gap-2 sm:p-4 lg:grid-cols-6">
      {photos.map((p) => {
        const mine = meId !== null && p.pickedBy.includes(meId);
        const others = p.pickedBy.filter((id) => id !== meId).map((id) => names.get(id) ?? '?');
        return (
          <li
            key={p.id}
            className={`relative aspect-square overflow-hidden rounded-sm bg-neutral-200 [content-visibility:auto] ${
              mine ? 'ring-4 ring-rose-500 ring-inset' : ''
            }`}
          >
            <button type="button" className="block h-full w-full" onClick={() => onOpen(p.id)} aria-label={`Xem ảnh ${p.fileName}`}>
              <img
                src={p.thumbUrl}
                alt=""
                loading="lazy"
                decoding="async"
                width={p.width}
                height={p.height}
                className={`h-full w-full object-cover ${mine ? 'scale-95' : ''} transition-transform`}
              />
            </button>
            <button
              type="button"
              aria-pressed={mine}
              aria-label={mine ? `Bỏ chọn ${p.fileName}` : `Chọn ${p.fileName}`}
              disabled={!album.selectionOpen}
              onClick={() => onTogglePick(p.id)}
              className={`absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full border-2 shadow disabled:cursor-default ${
                mine ? 'border-rose-500 bg-rose-500 text-white' : 'border-white bg-black/30 text-white/90 hover:bg-black/50'
              } ${!album.selectionOpen && !mine ? 'hidden' : ''}`}
            >
              <CheckIcon width={18} height={18} />
            </button>
            {p.edited && (
              <span className="pointer-events-none absolute left-1 top-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[11px] text-white">
                Đã sửa
              </span>
            )}
            <div className="pointer-events-none absolute inset-x-1 bottom-1 flex items-end justify-between gap-1">
              {others.length > 0 ? (
                <span title={`${others.join(', ')} đã chọn`} className="truncate rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white">
                  {others.length === 1 ? others[0] : `${others[0]} +${others.length - 1}`}
                </span>
              ) : (
                <span />
              )}
              {p.commentCount > 0 && (
                <span className="flex items-center gap-0.5 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white">
                  <ChatIcon width={12} height={12} />
                  {p.commentCount}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

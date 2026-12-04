import type { PublicAlbum, PublicPhoto } from '@proofing/shared';
import { MasonryGrid } from '../ui/MasonryGrid';
import { ChatIcon, HeartIcon } from '../ui/icons';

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
    return <p className="px-4 py-24 text-center text-sm text-neutral-400">Không có ảnh nào khớp bộ lọc.</p>;
  }
  const names = new Map(album.choosers.map((c) => [c.id, c.displayName]));
  const meId = album.me?.id ?? null;

  return (
    <MasonryGrid
      items={photos}
      getKey={(p) => p.id}
      columnWidth={280}
      gap={6}
      className="mx-auto max-w-[1600px] px-1.5 sm:px-4"
      itemClassName="[content-visibility:auto]"
      renderItem={(p) => {
        const mine = meId !== null && p.pickedBy.includes(meId);
        const others = p.pickedBy.filter((id) => id !== meId).map((id) => names.get(id) ?? '?');
        return (
          <div className="group relative h-full w-full overflow-hidden rounded-xl bg-neutral-100">
            <button type="button" className="block h-full w-full" onClick={() => onOpen(p.id)} aria-label={`Xem ảnh ${p.fileName}`}>
              <img
                src={p.thumbUrl}
                alt=""
                loading="lazy"
                decoding="async"
                width={p.width}
                height={p.height}
                className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
              />
            </button>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent opacity-80 transition group-hover:opacity-100" />

            {p.edited && (
              <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 shadow-sm backdrop-blur">
                Đã sửa
              </span>
            )}

            <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center gap-1.5 text-[11px] font-medium text-white">
              {others.length > 0 && (
                <span
                  title={`${others.join(', ')} đã chọn`}
                  className="flex min-w-0 items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 backdrop-blur"
                >
                  <HeartIcon filled width={10} height={10} className="shrink-0 text-rose-400" />
                  <span className="truncate">{others.length === 1 ? others[0] : `${others[0]} +${others.length - 1}`}</span>
                </span>
              )}
              {p.commentCount > 0 && (
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 backdrop-blur">
                  <ChatIcon width={11} height={11} />
                  {p.commentCount}
                </span>
              )}
            </div>

            <button
              type="button"
              aria-pressed={mine}
              aria-label={mine ? `Bỏ chọn ${p.fileName}` : `Chọn ${p.fileName}`}
              disabled={!album.selectionOpen}
              onClick={() => onTogglePick(p.id)}
              className={`absolute bottom-1 right-1 flex h-10 w-10 items-center justify-center rounded-full transition active:scale-90 disabled:cursor-default ${
                mine ? 'text-rose-500' : 'text-white hover:scale-110'
              } ${!album.selectionOpen && !mine ? 'hidden' : ''}`}
            >
              <HeartIcon
                filled={mine}
                width={26}
                height={26}
                strokeWidth={1.8}
                className={`drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)] ${mine ? 'animate-heart-pop' : ''}`}
              />
            </button>
          </div>
        );
      }}
    />
  );
}

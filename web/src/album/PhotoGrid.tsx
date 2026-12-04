import { useState } from 'react';
import type { PublicAlbum, PublicPhoto } from '@proofing/shared';
import { publicApi } from '../api/public';
import { HeartBurst } from '../ui/HeartBurst';
import { MasonryGrid } from '../ui/MasonryGrid';
import { galleryColumns } from '../ui/masonry';
import { ChatIcon, DownloadIcon, HeartIcon } from '../ui/icons';

interface PhotoGridProps {
  token: string;
  album: PublicAlbum;
  photos: PublicPhoto[];
  onOpen: (photoId: string) => void;
  onTogglePick: (photoId: string) => void;
}

export function PhotoGrid({ token, album, photos, onOpen, onTogglePick }: PhotoGridProps) {
  if (photos.length === 0) {
    return <p className="px-4 py-24 text-center text-sm text-neutral-400">Không có ảnh nào khớp bộ lọc.</p>;
  }
  const names = new Map(album.choosers.map((c) => [c.id, c.displayName]));
  const meId = album.me?.id ?? null;

  return (
    <MasonryGrid
      items={photos}
      getKey={(p) => p.id}
      columns={galleryColumns}
      gap={12}
      className="mx-auto max-w-[1600px] px-2 sm:px-4"
      itemClassName="[content-visibility:auto]"
      renderItem={(p) => (
        <Tile
          token={token}
          album={album}
          photo={p}
          mine={meId !== null && p.pickedBy.includes(meId)}
          others={p.pickedBy.filter((id) => id !== meId).map((id) => names.get(id) ?? '?')}
          onOpen={onOpen}
          onTogglePick={onTogglePick}
        />
      )}
    />
  );
}

interface TileProps {
  token: string;
  album: PublicAlbum;
  photo: PublicPhoto;
  mine: boolean;
  others: string[];
  onOpen: (photoId: string) => void;
  onTogglePick: (photoId: string) => void;
}

function Tile({ token, album, photo: p, mine, others, onOpen, onTogglePick }: TileProps) {
  const [burst, setBurst] = useState(0);
  const toggle = () => {
    if (!mine) setBurst((b) => b + 1);
    onTogglePick(p.id);
  };

  return (
    // Không overflow-hidden ở khung ngoài để tim nhỏ bắn ra ngoài mép ảnh không bị cắt.
    <div className="group relative h-full w-full">
      <button type="button" className="block h-full w-full overflow-hidden rounded-lg bg-neutral-100" onClick={() => onOpen(p.id)} aria-label={`Xem ảnh ${p.fileName}`}>
        <img
          src={p.thumbUrl}
          alt=""
          loading="lazy"
          decoding="async"
          width={p.width}
          height={p.height}
          className="h-full w-full object-cover"
        />
      </button>
      <div className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-t from-black/40 via-transparent to-black/10 opacity-70 transition-opacity group-hover:opacity-100" />

      {p.edited && (
        <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 shadow-sm backdrop-blur">
          Đã sửa
        </span>
      )}

      {album.allowDownload && (
        <a
          href={publicApi.photoDownloadUrl(token, p.id)}
          download
          aria-label={`Tải ảnh ${p.fileName}`}
          title="Tải ảnh"
          className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-neutral-800 opacity-0 shadow-sm backdrop-blur transition hover:bg-white focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden"
        >
          <DownloadIcon width={17} height={17} />
        </a>
      )}

      <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-center gap-1.5 pr-10 text-[11px] font-medium text-white">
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
        onClick={toggle}
        className={`absolute bottom-1 right-1 flex h-11 w-11 items-center justify-center rounded-full transition active:scale-90 disabled:cursor-default ${
          mine ? 'text-rose-500' : 'text-white hover:scale-110'
        } ${!album.selectionOpen && !mine ? 'hidden' : ''}`}
      >
        {burst > 0 && <HeartBurst key={burst} size={30} />}
        <HeartIcon
          filled={mine}
          width={26}
          height={26}
          strokeWidth={1.8}
          className={`relative drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)] ${mine ? 'animate-heart-pop' : ''}`}
        />
      </button>
    </div>
  );
}

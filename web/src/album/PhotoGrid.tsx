import { useState } from 'react';
import type { PublicAlbum, PublicPhoto } from '@trap-anh/shared';
import { publicApi } from '../api/public';
import { FlyingHeart } from '../ui/FlyingHeart';
import { MasonryGrid } from '../ui/MasonryGrid';
import { galleryColumns } from '../ui/masonry';
import { DownloadIcon, HeartIcon } from '../ui/icons';
import { EditedBadge, PrintBadge, TileFooter } from '../ui/photo/TileBadges';
import { printOptions } from './print-photos';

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
      className="px-4"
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
  const printLabels = album.closedReason === 'view-only' ? [] : printOptions
    .filter(({ flag }) => p[flag])
    .map(({ kind, label }) => ({ kind, label, id: `photo-${p.id}-print-${kind}` }));
  const printLabelIds = printLabels.length > 0 ? printLabels.map(({ id }) => id).join(' ') : undefined;
  const toggle = () => {
    if (album.me) setBurst((b) => mine ? 0 : b + 1);
    onTogglePick(p.id);
  };

  return (
    // Chỉ cắt ảnh theo góc bo để tim có thể bay lên trên khung.
    <div className="group relative h-full w-full">
      <button type="button" className="block h-full w-full overflow-hidden rounded-photo bg-neutral-100" onClick={() => onOpen(p.id)} aria-label={`Xem ảnh ${p.fileName}`} aria-describedby={printLabelIds} data-album-guide={p.edited ? 'photo edited' : 'photo'}>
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
      <div className="pointer-events-none absolute inset-0 rounded-photo bg-gradient-to-t from-black/40 via-transparent to-black/10 opacity-70 transition-opacity group-hover:opacity-100" />

      {(Boolean(p.edited) || printLabels.length > 0) && (
        <div className="pointer-events-none absolute left-2 top-2 flex flex-col items-start gap-1">
          {printLabels.map(({ kind, label, id }) => (
            <PrintBadge id={id} key={kind} kind={kind} label={label} />
          ))}
          {p.edited && <EditedBadge inline />}
        </div>
      )}

      {album.allowDownload && (
        <a
          href={publicApi.photoDownloadUrl(token, p.id)}
          download
          aria-label={`Tải ảnh ${p.fileName}`}
          title="Tải ảnh"
          className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-button bg-surface/90 text-neutral-800 opacity-0 shadow-sm backdrop-blur transition hover:bg-surface focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden"
        >
          <DownloadIcon width={17} height={17} />
        </a>
      )}

      <TileFooter pickedBy={others} commentCount={p.commentCount} reserveRight />
      {burst > 0 && <FlyingHeart key={burst} className="w-[clamp(2.75rem,7vw,5.5rem)]" rise={52} />}

      <button
        type="button"
        data-album-guide="pick"
        aria-pressed={mine}
        aria-label={mine ? `Bỏ chọn ${p.fileName}` : `Chọn ${p.fileName}`}
        disabled={!album.selectionOpen}
        onClick={toggle}
        className={`absolute bottom-1 right-1 flex h-11 w-11 items-center justify-center rounded-button transition active:scale-90 disabled:cursor-default ${
          mine ? 'text-rose-500' : 'text-white hover:scale-110'
        } ${!album.selectionOpen && !mine ? 'hidden' : ''}`}
      >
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

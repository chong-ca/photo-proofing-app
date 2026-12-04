import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { AlbumStatus, AlbumSummary } from '@proofing/shared';
import { albumsKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { formatDateTime } from '../album/deadline';
import { useNow } from '../ui/use-now';
import { STATUS_LABEL, STATUS_ORDER } from './status';

export function PipelinePage() {
  const [search, setSearch] = useState('');
  const now = useNow(60_000);
  // Khách chọn ảnh liên tục: làm mới để studio thấy album chuyển cột mà không phải tải lại trang.
  const albums = useQuery({ queryKey: albumsKey, queryFn: ({ signal }) => studioApi.albums(signal), refetchInterval: 60_000 });

  const columns = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (albums.data ?? []).filter((a) => !q || a.title.toLowerCase().includes(q) || a.code.toLowerCase().includes(q));
    const by = new Map<AlbumStatus, AlbumSummary[]>(STATUS_ORDER.map((s) => [s, []]));
    for (const a of list) by.get(a.status)?.push(a);
    return by;
  }, [albums.data, search]);

  return (
    <main className="mx-auto max-w-7xl px-4 py-4">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-neutral-900">Album</h1>
        <input
          className={`${input} ml-auto max-w-xs py-2`}
          type="search"
          placeholder="Tìm theo tên hoặc mã album"
          aria-label="Tìm album"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Link to="/studio/albums/new" className={btn.primary}>
          + Tạo album
        </Link>
      </div>

      {albums.isPending && <p className="text-sm text-neutral-500">Đang tải album…</p>}
      {albums.isError && <p className="text-sm text-red-600">{errorMessage(albums.error)}</p>}
      {albums.data?.length === 0 && (
        <div className="rounded-xl border border-dashed border-neutral-300 p-10 text-center">
          <p className="mb-3 text-neutral-600">Chưa có album nào.</p>
          <Link to="/studio/albums/new" className={btn.primary}>
            Tạo album đầu tiên
          </Link>
        </div>
      )}

      {albums.data && albums.data.length > 0 && (
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4">
          {STATUS_ORDER.map((status) => {
            const items = columns.get(status) ?? [];
            return (
              <section key={status} aria-label={STATUS_LABEL[status]} className="w-72 shrink-0 snap-start rounded-xl bg-neutral-100 p-2">
                <h2 className="mb-2 flex items-center justify-between px-1 text-sm font-semibold text-neutral-700">
                  {STATUS_LABEL[status]} <span className="rounded-full bg-white px-2 text-xs">{items.length}</span>
                </h2>
                <ul className="flex flex-col gap-2">
                  {items.map((a) => (
                    <li key={a.id}>
                      <AlbumCard album={a} now={now} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}

function AlbumCard({ album, now }: { album: AlbumSummary; now: number }) {
  const overdue =
    album.selectionDeadline !== null &&
    (album.status === 'SENT' || album.status === 'SELECTING') &&
    Date.parse(album.selectionDeadline) <= now;
  return (
    <Link to={`/studio/albums/${album.id}`} className="block overflow-hidden rounded-lg bg-white shadow-sm hover:shadow">
      <div className="aspect-[3/1] bg-neutral-200">
        {album.coverUrl && <img src={album.coverUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}
      </div>
      <div className="p-2.5">
        <p className="truncate font-medium text-neutral-900">{album.title}</p>
        <p className="truncate text-xs text-neutral-500">{album.code}</p>
        <p className="mt-1 text-xs text-neutral-700">
          {album.photoCount} ảnh · đã chọn {album.pickedCount}
          {album.quota !== null && `/${album.quota}`}
          {album.editedCount > 0 && ` · ${album.editedCount} bản sửa`}
        </p>
        {album.selectionDeadline && (album.status === 'SENT' || album.status === 'SELECTING') && (
          <p className={`mt-0.5 text-xs ${overdue ? 'font-medium text-red-600' : 'text-neutral-500'}`}>
            {overdue ? 'Quá hạn chọn' : 'Hạn chọn'} {formatDateTime(album.selectionDeadline)}
          </p>
        )}
      </div>
    </Link>
  );
}

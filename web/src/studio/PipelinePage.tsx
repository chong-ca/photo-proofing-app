import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { AlbumStatus, AlbumSummary } from '@proofing/shared';
import { albumsKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { formatDateTime } from '../album/deadline';
import { PlusIcon, SearchIcon } from '../ui/icons';
import { useNow } from '../ui/use-now';
import { STATUS_DOT, STATUS_LABEL, STATUS_ORDER } from './status';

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
    <main className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight text-neutral-900">Album</h1>
        <div className="relative ml-auto w-full max-w-xs">
          <SearchIcon width={16} height={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            className={`${input} rounded-full bg-white py-2 pl-10`}
            type="search"
            placeholder="Tìm theo tên hoặc mã album"
            aria-label="Tìm album"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Link to="/studio/albums/new" className={btn.primary}>
          <PlusIcon width={16} height={16} /> Tạo album
        </Link>
      </div>

      {albums.isPending && <p className="text-sm text-neutral-500">Đang tải album…</p>}
      {albums.isError && <p className="text-sm text-red-600">{errorMessage(albums.error)}</p>}
      {albums.data?.length === 0 && (
        <div className="rounded-3xl border-2 border-dashed border-neutral-200 bg-white p-14 text-center">
          <p className="mb-4 text-neutral-500">Chưa có album nào.</p>
          <Link to="/studio/albums/new" className={btn.primary}>
            Tạo album đầu tiên
          </Link>
        </div>
      )}

      {albums.data && albums.data.length > 0 && (
        <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-4">
          {STATUS_ORDER.map((status) => {
            const items = columns.get(status) ?? [];
            return (
              <section key={status} aria-label={STATUS_LABEL[status]} className="w-72 shrink-0 snap-start">
                <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-semibold text-neutral-800">
                  <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status]}`} aria-hidden="true" />
                  {STATUS_LABEL[status]} <span className="font-normal text-neutral-400">{items.length}</span>
                </h2>
                <ul className="flex min-h-24 flex-col gap-3 rounded-3xl bg-neutral-100/70 p-2">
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
    <Link
      to={`/studio/albums/${album.id}`}
      className="group block overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-neutral-900/5 transition hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="aspect-[16/9] overflow-hidden bg-neutral-100">
        {album.coverUrl && (
          <img src={album.coverUrl} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
        )}
      </div>
      <div className="p-3.5">
        <p className="truncate font-semibold tracking-tight text-neutral-900">{album.title}</p>
        <p className="truncate text-xs text-neutral-400">{album.code}</p>
        <p className="mt-2 text-xs text-neutral-600">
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

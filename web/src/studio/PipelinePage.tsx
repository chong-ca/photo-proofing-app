import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import type { AlbumStatus, AlbumSummary } from '@trap-anh/shared';
import { albumsKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { formatDateTime } from '../album/deadline';
import { HeartIcon, ImageIcon, LockIcon, PencilIcon, PlusIcon, SearchIcon } from '../ui/icons';
import { useNow } from '../ui/use-now';
import { isManuallyLocked, STATUS_DOT, STATUS_LABEL, STATUS_ORDER, STATUS_TONE, STORAGE_CLEANUP_LABEL } from './status';

type StatusTab = AlbumStatus | 'all';

export function PipelinePage() {
  const [search, setSearch] = useState('');
  const [params, setParams] = useSearchParams();
  const now = useNow(60_000);
  // Khách chọn ảnh liên tục: làm mới để studio thấy album đổi trạng thái mà không phải tải lại trang.
  const albums = useQuery({ queryKey: albumsKey, queryFn: ({ signal }) => studioApi.albums(signal), refetchInterval: 60_000 });

  // Tab nằm trên URL để quay lại từ trang chi tiết vẫn đúng tab; giá trị lạ thì về "Tất cả".
  const tab: StatusTab = STATUS_ORDER.find((s) => s === params.get('status')) ?? 'all';
  const setTab = (t: StatusTab) =>
    setParams(
      (p) => {
        if (t === 'all') p.delete('status');
        else p.set('status', t);
        return p;
      },
      { replace: true },
    );

  const matched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (albums.data ?? []).filter((a) => !q || a.title.toLowerCase().includes(q) || a.code.toLowerCase().includes(q));
  }, [albums.data, search]);
  const counts = new Map<StatusTab, number>([['all', matched.length], ...STATUS_ORDER.map((s): [StatusTab, number] => [s, 0])]);
  for (const a of matched) counts.set(a.status, (counts.get(a.status) ?? 0) + 1);
  const rows = tab === 'all' ? matched : matched.filter((a) => a.status === tab);
  const scheduled = (albums.data ?? []).flatMap((a) =>
    a.storageCleanup?.state === 'scheduled' ? [{ album: a, eligibleAt: a.storageCleanup.eligibleAt }] : [],
  ).sort((a, b) => a.eligibleAt.localeCompare(b.eligibleAt));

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
      {scheduled.length > 0 && (
        <details className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <summary className="cursor-pointer font-semibold">{scheduled.length} album sắp bị xoá ảnh khỏi kho</summary>
          <ul className="mt-2 space-y-1 pl-4">
            {scheduled.map(({ album, eligibleAt }) => (
              <li key={album.id}>
                <Link className="underline" to={`/studio/albums/${album.id}?tab=settings`}>{album.title} ({album.code})</Link>
                {' · Có thể bắt đầu dọn từ '}{formatDateTime(eligibleAt)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {albums.data?.length === 0 && (
        <div className="rounded-3xl border-2 border-dashed border-neutral-200 bg-white p-14 text-center">
          <p className="mb-4 text-neutral-500">Chưa có album nào.</p>
          <Link to="/studio/albums/new" className={btn.primary}>
            Tạo album đầu tiên
          </Link>
        </div>
      )}

      {albums.data && albums.data.length > 0 && (
        <>
          <div role="tablist" aria-label="Trạng thái album" className="-mx-4 mb-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none]">
            {(['all', ...STATUS_ORDER] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                  tab === t ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900'
                }`}
              >
                {t !== 'all' && <span className={`h-2 w-2 rounded-full ${STATUS_DOT[t]}`} aria-hidden="true" />}
                {t === 'all' ? 'Tất cả' : STATUS_LABEL[t]}{' '}
                <span className={`tabular-nums ${tab === t ? 'text-white/60' : 'text-neutral-400'}`}>{counts.get(t) ?? 0}</span>
              </button>
            ))}
          </div>

          {rows.length === 0 ? (
            <p className="rounded-3xl bg-white py-16 text-center text-sm text-neutral-400 ring-1 ring-neutral-900/5">
              {search.trim() ? 'Không có album nào khớp tìm kiếm.' : 'Chưa có album nào ở trạng thái này.'}
            </p>
          ) : (
            <ul aria-label="Danh sách album" className="divide-y divide-neutral-100 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-neutral-900/5">
              {rows.map((a) => (
                <li key={a.id}>
                  <AlbumRow album={a} now={now} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}

function AlbumRow({ album, now }: { album: AlbumSummary; now: number }) {
  const choosing = album.status === 'SENT' || album.status === 'SELECTING';
  const overdue = choosing && album.selectionDeadline !== null && Date.parse(album.selectionDeadline) <= now;
  return (
    <Link to={`/studio/albums/${album.id}`} className="group flex items-center gap-4 px-4 py-3 transition hover:bg-neutral-50">
      <div className="h-14 w-20 shrink-0 overflow-hidden rounded-xl bg-neutral-100">
        {album.coverUrl ? (
          <img src={album.coverUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <ImageIcon width={22} height={22} className="m-auto h-full text-neutral-300" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2">
          <span className="truncate font-semibold tracking-tight text-neutral-900">{album.title}</span>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_TONE[album.status]}`}>{STATUS_LABEL[album.status]}</span>
          {isManuallyLocked(album) && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-900 px-2 py-0.5 text-[11px] font-medium text-white">
              <LockIcon width={11} height={11} /> Đang khoá
            </span>
          )}
        </p>
        <p className="mt-0.5 truncate text-xs text-neutral-500">
          {album.code} · tạo {formatDateTime(album.createdAt)}
          {choosing && album.selectionDeadline && (
            <span className={overdue ? 'font-medium text-red-600' : ''}>
              {' · '}
              {overdue ? 'Quá hạn chọn' : 'Hạn chọn'} {formatDateTime(album.selectionDeadline)}
            </span>
          )}
        </p>
        {album.storageCleanup && (
          <p className="mt-1 text-xs font-medium text-amber-800">{STORAGE_CLEANUP_LABEL[album.storageCleanup.state]}</p>
        )}
      </div>

      <div className="hidden shrink-0 items-center gap-4 text-sm tabular-nums text-neutral-600 sm:flex">
        <span className="flex items-center gap-1.5" title="Số ảnh">
          <ImageIcon width={15} height={15} className="text-neutral-400" />
          {album.photoCount}
        </span>
        <span className="flex items-center gap-1.5" title="Khách đã chọn">
          <HeartIcon width={15} height={15} className="text-rose-400" />
          {album.pickedCount}
          {album.quota !== null && <span className="text-neutral-400">/{album.quota}</span>}
        </span>
        <span className="flex items-center gap-1.5" title="Bản chỉnh sửa">
          <PencilIcon width={15} height={15} className="text-neutral-400" />
          {album.editedCount}
        </span>
      </div>
    </Link>
  );
}

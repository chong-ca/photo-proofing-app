import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useOutlet, useSearchParams } from 'react-router';
import type { AlbumStatus, AlbumSummary } from '@trap-anh/shared';
import { albumsKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { formatDateTime } from '../album/deadline';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, CloseIcon, HeartIcon, ImageIcon, LockIcon, PencilIcon, PlusIcon, SearchIcon, SortIcon } from '../ui/icons';
import { useNow } from '../ui/use-now';
import { useResponsiveDialog } from '../ui/useResponsiveDialog';
import { AssignedAlbumPackageBadge } from './AlbumPackageBadge';
import { isManuallyLocked, STATUS_DOT, STATUS_LABEL, STATUS_ORDER, STATUS_TONE, STORAGE_CLEANUP_LABEL } from './status';

type StatusTab = AlbumStatus | 'all';
const STATUS_TABS = ['all', ...STATUS_ORDER] as const;

function statusLabel(status: StatusTab) {
  if (status === 'all') return 'Tất cả';
  return status === 'EDITING' ? 'Đang sửa' : STATUS_LABEL[status];
}

export function PipelinePage() {
  const [search, setSearch] = useState('');
  const [params, setParams] = useSearchParams();
  const modal = useOutlet();
  const createTrigger = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (modal === null && createTrigger.current) {
      createTrigger.current.focus({ preventScroll: true });
      createTrigger.current = null;
    }
  }, [modal]);
  const statusSheet = useResponsiveDialog('(min-width: 64rem)');
  const now = useNow(60_000);
  // Khách chọn ảnh liên tục: làm mới để studio thấy album đổi trạng thái mà không phải tải lại trang.
  const albums = useQuery({ queryKey: albumsKey, queryFn: ({ signal }) => studioApi.albums(signal), refetchInterval: 60_000 });

  // Tab nằm trên URL để quay lại từ trang chi tiết vẫn đúng tab; giá trị lạ thì về "Tất cả".
  const tab: StatusTab = STATUS_ORDER.find((s) => s === params.get('status')) ?? 'all';
  const listState = tab === 'all' ? undefined : { albumListStatus: tab };
  const newAlbumPath = { pathname: '/studio/albums/new', search: params.toString() };
  const newAlbumState = { ...listState, fromAlbumList: true };
  const rememberCreateTrigger = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) createTrigger.current = event.currentTarget;
  };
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
  const hasAlbums = Boolean(albums.data?.length);
  const scheduled = (albums.data ?? []).flatMap((a) =>
    a.storageCleanup?.state === 'scheduled' ? [{ album: a, eligibleAt: a.storageCleanup.eligibleAt }] : [],
  ).sort((a, b) => a.eligibleAt.localeCompare(b.eligibleAt));

  const list = (
    <main inert={modal !== null} className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-neutral-200/80 pb-5 lg:grid-cols-[minmax(0,1fr)_20rem_auto]">
        <h1 className="text-3xl font-semibold tracking-tight text-neutral-900">Album</h1>
        <Link to={newAlbumPath} state={newAlbumState} data-studio-guide="create" aria-haspopup="dialog" onClick={rememberCreateTrigger} className={`${btn.primary} whitespace-nowrap lg:col-start-3 lg:row-start-1`}>
          <PlusIcon width={16} height={16} /> Tạo album
        </Link>
        <div data-studio-guide="search" className="col-span-2 flex min-w-0 gap-2 lg:col-span-1 lg:col-start-2 lg:row-start-1">
          <div className="relative min-w-0 flex-1">
            <SearchIcon width={16} height={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              className={`${input} min-h-11 bg-surface py-2 pr-2 pl-9`}
              type="search"
              placeholder="Tìm album"
              aria-label="Tìm album"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {hasAlbums && (
            <button
              {...statusSheet.trigger}
              type="button"
              aria-label={`Trạng thái: ${statusLabel(tab)}`}
              className={`flex min-h-11 min-w-0 max-w-1/2 items-center gap-1.5 rounded-button border px-3 text-sm font-medium lg:hidden ${
                tab === 'all' ? 'border-neutral-200 bg-surface text-neutral-700' : 'border-transparent bg-neutral-900 text-surface'
              }`}
            >
              <SortIcon width={15} height={15} className="shrink-0" />
              <span className="truncate">{tab === 'all' ? 'Trạng thái' : statusLabel(tab)}</span>
              <ChevronDownIcon width={14} height={14} className="shrink-0" />
            </button>
          )}
        </div>
      </div>

      <AlbumStatusSheet
        sheet={statusSheet}
        tab={tab}
        counts={counts}
        onSelect={(status) => {
          statusSheet.close();
          setTab(status);
        }}
      />

      {albums.isPending && <p className="text-sm text-neutral-500">Đang tải album…</p>}
      {albums.isError && <p className="text-sm text-error">{errorMessage(albums.error)}</p>}
      {scheduled.length > 0 && (
        <details className="mb-4 rounded-panel border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <summary className="cursor-pointer font-semibold">{scheduled.length} album sắp bị xoá ảnh khỏi kho</summary>
          <ul className="mt-2 space-y-1 pl-4">
            {scheduled.map(({ album, eligibleAt }) => (
              <li key={album.id}>
                <Link className="underline" to={`/studio/albums/${album.id}?tab=settings`} state={listState}>{album.title} ({album.code})</Link>
                {' · Có thể bắt đầu dọn từ '}{formatDateTime(eligibleAt)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {albums.data?.length === 0 && (
        <div className="rounded-panel border-2 border-dashed border-neutral-200 bg-surface p-14 text-center">
          <p className="mb-4 text-neutral-500">Chưa có album nào.</p>
          <Link to={newAlbumPath} state={newAlbumState} aria-haspopup="dialog" onClick={rememberCreateTrigger} className={btn.primary}>
            <PlusIcon width={16} height={16} /> Tạo album đầu tiên
          </Link>
        </div>
      )}

      {hasAlbums && (
        <>
          <div role="tablist" aria-label="Trạng thái album" className="mb-4 hidden gap-1 lg:flex lg:flex-wrap">
            {STATUS_TABS.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`flex shrink-0 items-center gap-2 rounded-button px-3.5 py-1.5 text-sm font-medium transition ${
                  tab === t ? 'bg-neutral-900 text-surface' : 'text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900'
                }`}
              >
                {t !== 'all' && <span className={`h-2 w-2 rounded-full ${STATUS_DOT[t]}`} aria-hidden="true" />}
                {statusLabel(t)}{' '}
                <span className={`tabular-nums ${tab === t ? 'text-surface/80' : 'text-neutral-400'}`}>{counts.get(t) ?? 0}</span>
              </button>
            ))}
          </div>

          {rows.length === 0 ? (
            <p className="rounded-panel bg-surface py-16 text-center text-sm text-neutral-400 ring-1 ring-neutral-900/5">
              {search.trim() ? 'Không có album nào khớp tìm kiếm.' : 'Chưa có album nào ở trạng thái này.'}
            </p>
          ) : (
            <ul aria-label="Danh sách album" className="grid auto-rows-fr grid-cols-1 gap-4 sm:block sm:divide-y sm:divide-neutral-100 sm:rounded-panel sm:bg-surface sm:shadow-sm sm:ring-1 sm:ring-neutral-900/5">
              {rows.map((a) => (
                <li key={a.id} className="group/list-item">
                  <AlbumRow album={a} now={now} listState={listState} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
  return <>{list}{modal}</>;
}

function AlbumStatusSheet({
  sheet,
  tab,
  counts,
  onSelect,
}: {
  sheet: ReturnType<typeof useResponsiveDialog>;
  tab: StatusTab;
  counts: Map<StatusTab, number>;
  onSelect: (status: StatusTab) => void;
}) {
  const titleId = `${sheet.dialog.id}-title`;
  return (
    <dialog
      {...sheet.dialog}
      aria-labelledby={titleId}
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-panel bg-surface shadow-2xl backdrop:bg-[#0a0a0a]/45 motion-safe:open:animate-panel-up"
    >
      <div className="px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mb-2 flex items-center justify-between gap-3 px-1">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight">Trạng thái album</h2>
          <button type="button" aria-label="Đóng bộ lọc" onClick={sheet.close} className="grid size-11 place-items-center rounded-button bg-neutral-100 text-neutral-700 hover:bg-neutral-200">
            <CloseIcon />
          </button>
        </div>
        <ul className="grid gap-1">
          {STATUS_TABS.map((status) => {
            const selected = status === tab;
            return (
              <li key={status}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelect(status)}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-button px-3 py-2 text-left text-sm font-medium ${
                    selected ? 'bg-neutral-100 text-neutral-900' : 'text-neutral-700 hover:bg-neutral-50'
                  }`}
                >
                  <span className={`size-2 shrink-0 rounded-full ${status === 'all' ? 'bg-neutral-700' : STATUS_DOT[status]}`} aria-hidden="true" />
                  <span className="flex-1">{statusLabel(status)}</span>
                  <span className="tabular-nums text-neutral-500">{counts.get(status) ?? 0}</span>
                  {selected ? <CheckIcon width={16} height={16} /> : <span className="size-4" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}

function AlbumRow({ album, now, listState }: {
  album: AlbumSummary;
  now: number;
  listState: { albumListStatus: AlbumStatus } | undefined;
}) {
  const choosing = album.status === 'SENT' || album.status === 'SELECTING';
  const overdue = choosing && album.selectionDeadline !== null && Date.parse(album.selectionDeadline) <= now;
  const albumPackage = album.albumPackage;
  const coverUrl = album.coverUrl;
  return (
    <Link
      to={`/studio/albums/${album.id}`}
      state={listState}
      className="group relative isolate flex h-full min-h-28 flex-col gap-3 overflow-hidden rounded-panel bg-surface px-4 py-4 shadow-sm ring-1 ring-neutral-300/90 transition-colors hover:bg-primary-soft focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary sm:h-auto sm:min-h-0 sm:flex-row sm:items-center sm:gap-4 sm:rounded-none sm:bg-transparent sm:py-3 sm:shadow-none sm:ring-0 sm:hover:bg-neutral-100/70 sm:group-first/list-item:rounded-t-panel sm:group-last/list-item:rounded-b-panel"
    >
      <div className={`pointer-events-none absolute inset-0 -z-10 sm:pointer-events-auto sm:static sm:z-auto sm:h-14 sm:w-20 sm:shrink-0 sm:overflow-hidden sm:rounded-photo sm:bg-neutral-100 ${coverUrl ? '' : 'grid place-items-center bg-neutral-200'}`}>
        {coverUrl ? (
          <>
            <img src={coverUrl} alt="" loading="lazy" className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105" />
            <span aria-hidden="true" className="absolute inset-0 bg-linear-to-r from-surface/95 via-surface/80 to-surface/55 sm:hidden" />
          </>
        ) : (
          <ImageIcon width={22} height={22} className="text-neutral-300 max-sm:mr-6 max-sm:size-16 max-sm:justify-self-end" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="flex flex-col gap-x-2 gap-y-1 sm:flex-row sm:items-center">
          <span title={album.title} className="truncate font-semibold tracking-tight text-neutral-900">{album.title}</span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:shrink-0 sm:flex-nowrap">
            <span className={`shrink-0 rounded-sm px-2 py-0.5 text-[11px] font-medium ${STATUS_TONE[album.status]}`}>{STATUS_LABEL[album.status]}</span>
            {isManuallyLocked(album) && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-neutral-900 px-2 py-0.5 text-[11px] font-medium text-white">
                <LockIcon width={11} height={11} /> Đang khoá
              </span>
            )}
            {overdue && (
              <span className="shrink-0 rounded-sm bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-800 sm:hidden">
                Quá hạn chọn
              </span>
            )}
          </span>
        </p>
        {albumPackage && (
          <div className="mt-1">
            <AssignedAlbumPackageBadge albumPackage={albumPackage} />
          </div>
        )}
        <p className="mt-0.5 hidden text-xs text-neutral-500 sm:block sm:truncate">
          {album.code} · tạo {formatDateTime(album.createdAt)}
          {choosing && album.selectionDeadline && (
            <span className={overdue ? 'font-medium text-error' : ''}>
              {' · '}
              {overdue ? 'Quá hạn chọn' : 'Hạn chọn'} {formatDateTime(album.selectionDeadline)}
            </span>
          )}
        </p>
        {album.storageCleanup && (
          <p className="mt-1 text-xs font-medium text-amber-800">{STORAGE_CLEANUP_LABEL[album.storageCleanup.state]}</p>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-900/10 pt-2.5 text-xs tabular-nums text-neutral-800 sm:flex-nowrap sm:gap-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4 sm:text-sm sm:text-neutral-600">
        <span className="flex items-center gap-1.5" title="Số ảnh">
          <ImageIcon width={15} height={15} className="text-neutral-600 sm:text-neutral-400" />
          {album.photoCount}
        </span>
        <span className="flex items-center gap-1.5" title="Khách đã chọn">
          <HeartIcon width={15} height={15} className="text-rose-700 sm:text-rose-400" />
          {album.pickedCount}
          {album.quota !== null && <span className="text-neutral-600 sm:text-neutral-400">/{album.quota}</span>}
        </span>
        <span className="flex items-center gap-1.5" title="Bản chỉnh sửa">
          <PencilIcon width={15} height={15} className="text-neutral-600 sm:text-neutral-400" />
          {album.editedCount}
        </span>
        <ChevronRightIcon width={15} height={15} className="ml-auto shrink-0 text-neutral-400 transition-colors group-hover:text-primary" />
      </div>
    </Link>
  );
}

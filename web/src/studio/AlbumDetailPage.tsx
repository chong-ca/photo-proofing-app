import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { AlbumDetail, StudioPhoto } from '@proofing/shared';
import { albumCommentsKey, albumKey, albumsKey, studioApi } from '../api/studio';
import { ApiError, errorMessage } from '../api/http';
import { FullScreenMessage } from '../NotFoundPage';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { btn } from '../ui/button';
import { ChatIcon, CheckIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { formatDateTime } from '../album/deadline';
import { EditAlbumForm } from './AlbumForm';
import { ExportDialog } from './ExportDialog';
import { StudioPhotoViewer } from './StudioPhotoViewer';
import { UploadPanel } from './UploadPanel';
import { STATUS_LABEL, STATUS_TONE } from './status';

type Tab = 'photos' | 'upload' | 'settings';
type Action = 'send' | 'unlock' | 'start-editing' | 'deliver';
type PhotoFilter = 'all' | 'picked' | 'commented' | 'edited' | 'missing-edit';

const FILTER_LABEL: Record<PhotoFilter, string> = {
  all: 'Tất cả',
  picked: 'Khách chọn',
  commented: 'Có góp ý',
  edited: 'Đã có bản sửa',
  'missing-edit': 'Chọn mà chưa sửa',
};

const ACTION_COPY: Record<Action, { label: string; confirm: string; detail: string; done: string }> = {
  send: {
    label: 'Gửi cho khách',
    confirm: 'Gửi album cho khách?',
    detail: 'Từ lúc này khách mở link sẽ xem và chọn được ảnh.',
    done: 'Đã gửi album. Copy link gửi cho khách nhé.',
  },
  unlock: {
    label: 'Mở lại cho khách chọn',
    confirm: 'Mở lại cho khách chọn?',
    detail: 'Khách sửa được lựa chọn và phải bấm Chốt lại. Lựa chọn cũ vẫn giữ nguyên.',
    done: 'Đã mở lại album cho khách',
  },
  'start-editing': {
    label: 'Bắt đầu chỉnh sửa',
    confirm: 'Chuyển sang khâu chỉnh sửa?',
    detail: 'Sau bước này không mở lại cho khách chọn được nữa.',
    done: 'Album đã sang khâu chỉnh sửa',
  },
  deliver: {
    label: 'Đánh dấu đã giao',
    confirm: 'Giao ảnh chỉnh sửa cho khách?',
    detail: 'Khách sẽ xem, so sánh trước/sau và tải được các bản chỉnh sửa.',
    done: 'Đã giao ảnh cho khách',
  },
};

function actionsFor(album: AlbumDetail): Action[] {
  switch (album.status) {
    case 'DRAFT':
      return ['send'];
    case 'SUBMITTED':
      return ['start-editing', 'unlock'];
    case 'EDITING':
      return ['deliver'];
    default:
      return [];
  }
}

export function AlbumDetailPage() {
  const { albumId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState<Action | 'delete' | null>(null);
  const [exporting, setExporting] = useState(false);
  const [filter, setFilter] = useState<PhotoFilter>('all');

  const album = useQuery({
    queryKey: albumKey(albumId),
    queryFn: ({ signal }) => studioApi.album(albumId, signal),
    refetchInterval: 30_000,
  });
  const comments = useQuery({
    queryKey: albumCommentsKey(albumId),
    queryFn: ({ signal }) => studioApi.comments(albumId, signal),
    refetchInterval: 30_000,
  });

  const transition = useMutation({
    mutationFn: (action: Action) => studioApi.transition(albumId, action),
    onSuccess: async (saved, action) => {
      qc.setQueryData(albumKey(albumId), saved);
      setConfirm(null);
      toast(ACTION_COPY[action].done);
      await qc.invalidateQueries({ queryKey: albumsKey });
    },
    onError: (err) => {
      setConfirm(null);
      toast(errorMessage(err), 'error');
      void qc.invalidateQueries({ queryKey: albumKey(albumId) });
    },
  });
  const remove = useMutation({
    mutationFn: () => studioApi.deleteAlbum(albumId),
    onSuccess: async () => {
      qc.removeQueries({ queryKey: albumKey(albumId) });
      await qc.invalidateQueries({ queryKey: albumsKey });
      toast('Đã xoá album');
      void navigate('/studio', { replace: true });
    },
    onError: (err) => {
      setConfirm(null);
      toast(errorMessage(err), 'error');
    },
  });

  const data = album.data;
  const visible = useMemo(() => (data ? data.photos.filter((p) => matches(p, filter)) : []), [data, filter]);

  if (album.error instanceof ApiError && album.error.status === 404) {
    return <FullScreenMessage title="Không tìm thấy album" action={<Link to="/studio" className={btn.secondary}>Về danh sách album</Link>} />;
  }
  if (!data) {
    return album.isError ? (
      <FullScreenMessage title="Không tải được album" detail={errorMessage(album.error)} />
    ) : (
      <FullScreenMessage title="Đang tải album…" />
    );
  }

  const tab = (params.get('tab') as Tab | null) ?? (data.photoCount === 0 ? 'upload' : 'photos');
  const setTab = (t: Tab) =>
    setParams((p) => {
      p.set('tab', t);
      p.delete('photo');
      return p;
    });
  const openPhotoId = params.get('photo');
  const setPhoto = (id: string | null, replace = false) =>
    setParams(
      (p) => {
        if (id) p.set('photo', id);
        else p.delete('photo');
        return p;
      },
      { replace },
    );

  const link = `${location.origin}/a/${data.publicToken}`;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast(data.hasPin ? 'Đã copy link. Nhớ gửi kèm mã PIN cho khách.' : 'Đã copy link album');
    } catch {
      toast('Trình duyệt chặn copy. Hãy copy link thủ công.', 'error');
    }
  };
  const pendingAction = confirm && confirm !== 'delete' ? confirm : null;

  return (
    <main className="mx-auto max-w-7xl px-4 py-4">
      <Link to="/studio" className="text-sm text-neutral-500 hover:underline">
        ← Danh sách album
      </Link>
      <div className="mt-1 flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-neutral-900">
            {data.title}
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_TONE[data.status]}`}>{STATUS_LABEL[data.status]}</span>
          </h1>
          <p className="text-sm text-neutral-500">
            {data.code} · {data.photoCount} ảnh · khách chọn {data.pickedCount}
            {data.quota !== null && `/${data.quota}`} · {data.editedCount} bản sửa
            {data.selectionDeadline && ` · hạn chọn ${formatDateTime(data.selectionDeadline)}`}
            {data.submittedAt && ` · chốt lúc ${formatDateTime(data.submittedAt)}`}
          </p>
          {data.choosers.length > 0 && (
            <p className="text-sm text-neutral-500">Người chọn: {data.choosers.map((c) => c.displayName).join(', ')}</p>
          )}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {data.status !== 'DRAFT' && (
            <button type="button" className={btn.secondary} onClick={() => void copyLink()}>
              Copy link khách{data.hasPin ? ' (có PIN)' : ''}
            </button>
          )}
          {data.photoCount > 0 && (
            <button type="button" className={btn.secondary} onClick={() => setExporting(true)}>
              Xuất danh sách
            </button>
          )}
          {actionsFor(data).map((action, i) => (
            <button
              key={action}
              type="button"
              className={i === 0 ? btn.primary : btn.secondary}
              disabled={action === 'send' && data.photoCount === 0}
              title={action === 'send' && data.photoCount === 0 ? 'Upload ảnh trước khi gửi' : undefined}
              onClick={() => setConfirm(action)}
            >
              {ACTION_COPY[action].label}
            </button>
          ))}
        </div>
      </div>

      <div role="tablist" className="mt-4 flex gap-1 border-b border-neutral-200">
        {(
          [
            ['photos', `Ảnh (${data.photoCount})`],
            ['upload', 'Upload'],
            ['settings', 'Cài đặt'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === value ? 'border-rose-600 font-semibold text-rose-700' : 'border-transparent text-neutral-600'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="py-4">
        {tab === 'photos' && (
          <>
            <div role="group" aria-label="Lọc ảnh" className="mb-3 flex flex-wrap gap-1">
              {(Object.keys(FILTER_LABEL) as PhotoFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={`rounded-full px-3 py-1.5 text-sm ${filter === f ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700'}`}
                >
                  {FILTER_LABEL[f]} <span className="opacity-70">{data.photos.filter((p) => matches(p, f)).length}</span>
                </button>
              ))}
            </div>
            {visible.length === 0 ? (
              <p className="py-10 text-center text-sm text-neutral-500">
                {data.photoCount === 0 ? 'Album chưa có ảnh. Vào tab Upload để thêm ảnh.' : 'Không có ảnh nào khớp bộ lọc.'}
              </p>
            ) : (
              <ul className="grid grid-cols-3 gap-1 sm:grid-cols-5 sm:gap-2 lg:grid-cols-8">
                {visible.map((p) => (
                  <li key={p.id} className="relative aspect-square overflow-hidden rounded bg-neutral-200">
                    <button type="button" className="block h-full w-full" aria-label={`Xem ảnh ${p.fileName}`} onClick={() => setPhoto(p.id)}>
                      <img src={p.thumbUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                    </button>
                    <div className="pointer-events-none absolute inset-x-1 top-1 flex justify-between">
                      {p.pickedBy.length > 0 ? (
                        <span className="flex items-center gap-0.5 rounded-full bg-rose-500 px-1.5 text-[11px] text-white" title="Khách đã chọn">
                          <CheckIcon width={12} height={12} />
                          {p.pickedBy.length > 1 && p.pickedBy.length}
                        </span>
                      ) : (
                        <span />
                      )}
                      {p.edited && <span className="rounded bg-emerald-600 px-1.5 text-[11px] text-white">Đã sửa</span>}
                    </div>
                    <div className="pointer-events-none absolute inset-x-1 bottom-1 flex justify-between text-[11px] text-white">
                      <span className="truncate rounded bg-black/60 px-1">{p.fileName}</span>
                      {p.commentCount > 0 && (
                        <span className="flex items-center gap-0.5 rounded bg-black/60 px-1">
                          <ChatIcon width={12} height={12} />
                          {p.commentCount}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {tab === 'upload' && <UploadPanel album={data} />}
        {tab === 'settings' && (
          <div className="flex max-w-2xl flex-col gap-8">
            <EditAlbumForm key={data.id} album={data} />
            <section className="rounded-xl border border-red-200 p-4">
              <h2 className="font-semibold text-red-700">Xoá album</h2>
              <p className="mb-2 text-sm text-neutral-600">Xoá toàn bộ ảnh, lượt chọn và góp ý. Link khách sẽ không mở được nữa.</p>
              <button type="button" className={`${btn.secondary} border-red-300 text-red-700`} onClick={() => setConfirm('delete')}>
                Xoá album
              </button>
            </section>
          </div>
        )}
      </div>

      {openPhotoId && data.photos.some((p) => p.id === openPhotoId) && (
        <StudioPhotoViewer
          album={data}
          comments={comments.data ?? []}
          order={(visible.some((p) => p.id === openPhotoId) ? visible : data.photos).map((p) => p.id)}
          photoId={openPhotoId}
          onNavigate={(id) => setPhoto(id, true)}
          onClose={() => setPhoto(null)}
        />
      )}

      <ExportDialog open={exporting} album={data} comments={comments.data ?? []} onClose={() => setExporting(false)} />

      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingAction ? ACTION_COPY[pendingAction].confirm : ''}
        confirmLabel={pendingAction ? ACTION_COPY[pendingAction].label : ''}
        busy={transition.isPending}
        onConfirm={() => pendingAction && transition.mutate(pendingAction)}
        onCancel={() => setConfirm(null)}
      >
        {pendingAction && ACTION_COPY[pendingAction].detail}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === 'delete'}
        title={`Xoá album “${data.title}”?`}
        confirmLabel="Xoá vĩnh viễn"
        danger
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirm(null)}
      >
        {data.photoCount} ảnh và mọi lựa chọn, góp ý của khách sẽ bị xoá. Không khôi phục được.
      </ConfirmDialog>
    </main>
  );
}

function matches(p: StudioPhoto, f: PhotoFilter): boolean {
  switch (f) {
    case 'all':
      return true;
    case 'picked':
      return p.pickedBy.length > 0;
    case 'commented':
      return p.commentCount > 0;
    case 'edited':
      return p.edited !== null;
    case 'missing-edit':
      return p.pickedBy.length > 0 && p.edited === null;
  }
}

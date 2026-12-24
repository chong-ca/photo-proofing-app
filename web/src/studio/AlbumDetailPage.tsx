import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { DEFAULT_COVER_POSITION, type AlbumDetail, type CoverPosition, type StudioPhoto } from '@trap-anh/shared';
import { albumCommentsKey, albumKey, albumsKey, studioApi } from '../api/studio';
import { ApiError, errorMessage } from '../api/http';
import { notificationsKey } from '../api/notifications';
import { FullScreenMessage } from '../NotFoundPage';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { MasonryGrid } from '../ui/MasonryGrid';
import { columnCount } from '../ui/masonry';
import { btn, chip } from '../ui/button';
import { CoverHero } from '../ui/CoverHero';
import { CalendarIcon, ChatIcon, CheckIcon, ChevronLeftIcon, CloseIcon, DownloadIcon, GridIcon, HeartIcon, ImageIcon, LinkIcon, LockIcon, MoveIcon, PencilIcon, SendIcon, SettingsIcon, TrashIcon, UnlockIcon, UploadIcon, WarningIcon } from '../ui/icons';
import { PhotoSort } from '../ui/photo/PhotoSort';
import { sortPhotos, type SortOrder } from '../ui/photo/sort-photos';
import { EditedBadge, PrintBadge, TileFooter } from '../ui/photo/TileBadges';
import { useToast } from '../ui/toast';
import { formatDateTime } from '../album/deadline';
import { isPrintPhoto, printOptions } from '../album/print-photos';
import { AlbumCoverPicker } from './AlbumCoverPicker';
import { CoverPositionEditor } from './CoverPositionEditor';
import { EditAlbumForm } from './AlbumForm';
import { ExportDialog } from './ExportDialog';
import { ExtraPhotosPanel } from './ExtraPhotosPanel';
import { StudioPhotoViewer } from './StudioPhotoViewer';
import { UploadPanel } from './UploadPanel';
import { SingleEditedUploadDialog } from './EditedUploadDialogs';
import { useUploader } from './use-uploader';
import { albumListPath, isManuallyLocked, isStorageLocked, STATUS_LABEL, STATUS_TONE, STORAGE_CLEANUP_LABEL } from './status';

type Tab = 'photos' | 'upload' | 'settings';
type Action = 'send' | 'lock' | 'unlock' | 'start-editing' | 'deliver';
interface ActionCopy {
  label: string;
  confirm: string;
  detail: string;
  done: string;
}
type PhotoFilter = 'all' | 'picked' | 'prints' | 'commented' | 'unresolved' | 'edited' | 'missing-edit';

const FILTER_LABEL: Record<PhotoFilter, string> = {
  all: 'Tất cả',
  picked: 'Khách chọn',
  prints: 'Ảnh in',
  commented: 'Có góp ý',
  unresolved: 'Cần xử lý',
  edited: 'Đã sửa',
  'missing-edit': 'Chờ sửa',
};

const FILTER_ICON = {
  all: GridIcon, picked: HeartIcon, commented: ChatIcon,
  prints: ImageIcon,
  unresolved: WarningIcon, edited: CheckIcon, 'missing-edit': PencilIcon,
};

const ACTION_ICON = {
  send: SendIcon, lock: LockIcon, unlock: UnlockIcon, 'start-editing': PencilIcon, deliver: CheckIcon,
};

const ACTION_COPY: Record<Action, ActionCopy> = {
  send: {
    label: 'Gửi cho khách',
    confirm: 'Gửi album cho khách?',
    detail: 'Từ lúc này khách mở link sẽ xem và chọn được ảnh.',
    done: 'Đã gửi album. Copy link gửi cho khách nhé.',
  },
  lock: {
    label: 'Khoá album',
    confirm: 'Khoá album?',
    detail: 'Khách vẫn xem được ảnh nhưng không chọn, góp ý hay chốt được cho tới khi bạn mở khoá.',
    done: 'Đã khoá album',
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

// Mở khoá album studio tự khoá (khách chưa chốt) khác với mở lại album khách đã chốt.
const UNLOCK_MANUAL: ActionCopy = {
  label: 'Mở khoá',
  confirm: 'Mở khoá album?',
  detail: 'Khách chọn và góp ý tiếp được như trước khi khoá.',
  done: 'Đã mở khoá album',
};

function copyFor(action: Action, album: AlbumDetail): ActionCopy {
  return action === 'unlock' && album.status !== 'SUBMITTED' ? UNLOCK_MANUAL : ACTION_COPY[action];
}

function actionsFor(album: AlbumDetail): Action[] {
  switch (album.status) {
    case 'DRAFT':
      return ['send'];
    case 'SENT':
    case 'SELECTING':
      return [album.lockedAt ? 'unlock' : 'lock'];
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
  return <StudioAlbumDetail key={albumId} albumId={albumId} />;
}

function StudioAlbumDetail({ albumId }: { albumId: string }) {
  const [params, setParams] = useSearchParams();
  const state: unknown = useLocation().state;
  const listPath = albumListPath(state);
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const uploader = useUploader(albumId);
  const [editedUpload, setEditedUpload] = useState<{ photoId: string; itemId?: string }>();
  const [confirm, setConfirm] = useState<Action | 'delete' | null>(null);
  const [exporting, setExporting] = useState(false);
  const [sort, setSort] = useState<SortOrder>('name-asc');
  const [coverPickerAlbumId, setCoverPickerAlbumId] = useState<string | null>(null);
  const [savingCover, setSavingCover] = useState(false);
  const [coverDraft, setCoverDraft] = useState<{ albumId: string; photoId: string; position: CoverPosition } | null>(null);
  const coverImage = useRef<HTMLImageElement>(null);
  const requestedFilter = params.get('filter');
  const filter = (Object.keys(FILTER_LABEL) as PhotoFilter[]).find((value) => value === requestedFilter) ?? 'all';
  const setFilter = (value: PhotoFilter) => setParams((p) => {
    if (value === 'all') p.delete('filter');
    else p.set('filter', value);
    return p;
  }, { replace: true, state });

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

  const saveCover = async (photoId: string, position: CoverPosition) => {
    if (savingCover) return;
    setSavingCover(true);
    try {
      const saved = await studioApi.selectCover(albumId, { coverPhotoId: photoId, coverPosition: position });
      await qc.cancelQueries({ queryKey: albumKey(albumId) });
      qc.setQueryData<AlbumDetail>(albumKey(albumId), (current) => current && { ...current, ...saved });
      setCoverDraft((draft) => draft?.albumId === albumId ? null : draft);
      toast('Đã lưu ảnh bìa');
      void qc.invalidateQueries({ queryKey: albumsKey });
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSavingCover(false);
    }
  };
  const transition = useMutation({
    mutationFn: ({ action }: { action: Action; copy: ActionCopy }) => studioApi.transition(albumId, action),
    onSuccess: async (saved, { copy }) => {
      qc.setQueryData(albumKey(albumId), saved);
      setConfirm(null);
      toast(copy.done);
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
      await Promise.all([
        qc.invalidateQueries({ queryKey: albumsKey }),
        qc.invalidateQueries({ queryKey: notificationsKey }),
      ]);
      toast('Đã xoá album');
      void navigate(listPath, { replace: true });
    },
    onError: (err) => {
      setConfirm(null);
      toast(errorMessage(err), 'error');
    },
  });

  const data = album.data;
  const storageLocked = data ? isStorageLocked(data) : false;
  const requestedTab = params.get('tab');
  const tab: Tab = requestedTab === 'settings' ? 'settings'
    : !storageLocked && (requestedTab === 'upload' || (!requestedTab && data?.photoCount === 0)) ? 'upload'
    : 'photos';
  const { clearFinished } = uploader;
  // Đổi tab (kể cả Back/Forward): chỉ dọn lịch sử đã xong, không huỷ upload/retry đang chờ.
  useEffect(() => {
    clearFinished();
  }, [tab, clearFinished]);
  const photos = data?.photos;
  const sortedPhotos = useMemo(() => sortPhotos(photos ?? [], sort), [photos, sort]);
  const unresolved = useMemo(
    () => comments.data?.filter((comment) => comment.author.kind === 'chooser' && !comment.resolved),
    [comments.data],
  );
  const unresolvedPhotoIds = useMemo(() => new Set(unresolved?.map((comment) => comment.photoId)), [unresolved]);
  const visible = useMemo(
    () => sortedPhotos.filter((photo) => matches(photo, filter, unresolvedPhotoIds)),
    [sortedPhotos, filter, unresolvedPhotoIds],
  );

  if (album.error instanceof ApiError && album.error.status === 404) {
    return <FullScreenMessage title="Không tìm thấy album" action={<Link to={listPath} className={btn.secondary}><ChevronLeftIcon width={16} height={16} /> Về danh sách album</Link>} />;
  }
  if (!data) {
    return album.isError ? (
      <FullScreenMessage title="Không tải được album" detail={errorMessage(album.error)} />
    ) : (
      <FullScreenMessage title="Đang tải album…" />
    );
  }

  const editedUploadPhoto = !storageLocked && data.photos.find((photo) => photo.id === editedUpload?.photoId);
  const cleanup = data.storageCleanup;
  const setTab = (t: Tab) =>
    setParams((p) => {
      p.set('tab', t);
      p.delete('photo');
      p.delete('comments');
      return p;
    }, { state });
  const openPhotoId = params.get('photo');
  const setPhoto = (id: string | null, replace = false) =>
    setParams(
      (p) => {
        if (id) p.set('photo', id);
        else {
          p.delete('photo');
          p.delete('comments');
        }
        return p;
      },
      { replace, state },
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
  const pendingCopy = pendingAction ? copyFor(pendingAction, data) : null;
  const coverPhotoId = data.coverPhotoId ?? data.photos[0]?.id;
  const coverLabel = data.coverUrl ? 'Đổi ảnh bìa' : 'Chọn ảnh bìa';
  const editingPhoto = !storageLocked && coverDraft?.albumId === albumId
    ? data.photos.find((photo) => photo.id === coverDraft.photoId) : undefined;
  const editingCover = editingPhoto?.previewUrl ? coverDraft : null;
  const previewCover = (photoId: string) => {
    setCoverPickerAlbumId(null);
    setCoverDraft({ albumId, photoId, position: photoId === coverPhotoId ? data.coverPosition : DEFAULT_COVER_POSITION });
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <Link to={listPath} className="inline-flex items-center gap-1 text-sm font-medium text-neutral-500 transition hover:text-neutral-900">
        <ChevronLeftIcon width={16} height={16} /> Danh sách album
      </Link>
      <CoverHero
        coverUrl={editingPhoto?.previewUrl ?? data.coverUrl}
        imageRef={coverImage}
        position={editingCover?.position ?? data.coverPosition}
        className="mt-3"
        editor={editingCover && (
          <CoverPositionEditor
            image={coverImage}
            position={editingCover.position}
            saving={savingCover}
            onChange={(position) => setCoverDraft({ ...editingCover, position })}
            onCancel={() => setCoverDraft(null)}
          />
        )}
        actions={!storageLocked && (
          <div className="flex flex-wrap justify-end gap-2">
            {editingCover ? (
              <>
                <button type="button" className={btn.secondary} disabled={savingCover} onClick={() => setCoverDraft(null)}><CloseIcon width={16} height={16} /> Huỷ</button>
                <button
                  type="button"
                  className={btn.primary}
                  disabled={savingCover}
                  onClick={() => void saveCover(editingCover.photoId, editingCover.position)}
                >
                  <CheckIcon width={16} height={16} /> {savingCover ? 'Đang lưu…' : 'Lưu ảnh bìa'}
                </button>
              </>
            ) : (
              <>
                {data.coverUrl && coverPhotoId && (
                  <button
                    type="button"
                    className={`${btn.secondary} size-11 shadow-sm max-sm:px-0 sm:w-auto sm:px-3`}
                    aria-label="Căn ảnh bìa"
                    title="Kéo để chỉnh vùng ảnh khách nhìn thấy"
                    disabled={savingCover}
                    onClick={() => previewCover(coverPhotoId)}
                  >
                    <MoveIcon className="size-5 sm:size-4" /> <span className="hidden sm:inline">Căn ảnh bìa</span>
                  </button>
                )}
                <button
                  type="button"
                  className={`${btn.secondary} size-11 bg-surface text-neutral-950 shadow-sm max-sm:px-0 sm:w-auto sm:px-3`}
                  aria-label={coverLabel}
                  data-studio-guide="cover"
                  aria-haspopup="dialog"
                  title="Chọn ảnh gốc trong album làm bìa"
                  disabled={savingCover}
                  onClick={() => setCoverPickerAlbumId(albumId)}
                >
                  <ImageIcon className="size-5 sm:size-4" />
                  <span className="hidden sm:inline">{coverLabel}</span>
                </button>
              </>
            )}
          </div>
        )}
      >
        <h1 className="flex flex-wrap items-center gap-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          {data.title}
          <span className={`rounded-sm px-2.5 py-0.5 text-xs font-medium ${STATUS_TONE[data.status]}`}>{STATUS_LABEL[data.status]}</span>
          {isManuallyLocked(data) && (
            <span className="inline-flex items-center gap-1 rounded-sm bg-surface px-2.5 py-0.5 text-xs font-medium text-neutral-900">
              <LockIcon width={12} height={12} /> Đang khoá
            </span>
          )}
        </h1>
        {!data.albumPackage && (
          <div className="mt-2">
            <button type="button" className="rounded-sm text-xs font-medium text-white/85 underline underline-offset-2 hover:text-white" onClick={() => setTab('settings')}>
              Gắn gói chụp
            </button>
          </div>
        )}
        <p className="mt-2 text-sm text-white/80">
          {data.code} · {data.photoCount} ảnh · khách chọn {data.pickedCount}
          {data.quota !== null && `/${data.quota}`} · {data.editedCount} bản sửa
          {data.selectionDeadline && ` · hạn chọn ${formatDateTime(data.selectionDeadline)}`}
          {data.submittedAt && ` · chốt lúc ${formatDateTime(data.submittedAt)}`}
        </p>
        {data.choosers.length > 0 && (
          <p className="text-sm text-white/80">Người chọn: {data.choosers.map((c) => c.displayName).join(', ')}</p>
        )}
      </CoverHero>
      {editingCover && <p className="mt-2 text-sm text-neutral-600">Kéo ảnh để căn vùng hiển thị, hoặc dùng các phím mũi tên.</p>}
      <span className="sr-only" role="status">
        {savingCover && 'Đang lưu ảnh bìa'}
      </span>
      {cleanup && (
        <section data-studio-guide="storage" aria-label="Trạng thái lưu trữ ảnh" className="mt-4 rounded-panel border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p className="font-semibold">{STORAGE_CLEANUP_LABEL[cleanup.state]}</p>
          {cleanup.state === 'scheduled' ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-3">
              <p>Có thể bắt đầu xoá ảnh từ {formatDateTime(cleanup.eligibleAt)}. Hãy gia hạn lưu trữ để giữ ảnh.</p>
              {tab !== 'settings' && (
                <button type="button" className="inline-flex items-center gap-1.5 font-semibold underline" onClick={() => setTab('settings')}><CalendarIcon width={16} height={16} /> Đổi hạn lưu trữ</button>
              )}
            </div>
          ) : (
            <p className="mt-1">
              {cleanup.state === 'purged' && `Hoàn tất lúc ${formatDateTime(cleanup.purgedAt)}. `}
              Danh sách ảnh, lượt chọn và góp ý vẫn xem được.
            </p>
          )}
        </section>
      )}
      <div className="mt-4 flex flex-wrap items-start gap-4">
        <div className="ml-auto flex flex-wrap gap-2">
          {data.status !== 'DRAFT' && !storageLocked && (
            <button type="button" data-studio-guide="copy-link" className={btn.secondary} onClick={() => void copyLink()}>
              <LinkIcon width={16} height={16} /> Copy link khách{data.hasPin ? ' (có PIN)' : ''}
            </button>
          )}
          {data.photoCount > 0 && (
            <button type="button" data-studio-guide="export" className={btn.secondary} onClick={() => setExporting(true)}>
              <DownloadIcon width={16} height={16} /> Xuất danh sách
            </button>
          )}
          {!storageLocked && actionsFor(data).map((action, i) => {
            const Icon = ACTION_ICON[action];
            return (
              <button
                key={action}
                type="button"
                data-studio-guide={`action-${action}`}
                className={i === 0 ? btn.primary : btn.secondary}
                disabled={action === 'send' && data.photoCount === 0}
                title={action === 'send' && data.photoCount === 0 ? 'Upload ảnh trước khi gửi' : undefined}
                onClick={() => setConfirm(action)}
              >
                <Icon width={16} height={16} />
                {copyFor(action, data).label}
              </button>
            );
          })}
        </div>
      </div>

      <ExtraPhotosPanel album={data} />

      <div role="tablist" className="mt-6 inline-flex gap-0.5 rounded-panel bg-neutral-200/60 p-1">
        {(
          [
            ['photos', 'Ảnh', ImageIcon],
            ['upload', 'Upload', UploadIcon],
            ['settings', 'Cài đặt', SettingsIcon],
          ] as const
        ).filter(([value]) => value !== 'upload' || !storageLocked).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            data-studio-guide={`${value}-tab`}
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`inline-flex items-center gap-1.5 rounded-button px-3 py-1.5 text-sm sm:px-4 font-medium transition ${tab === value ? 'bg-surface text-neutral-900 shadow-sm' : 'text-neutral-500 hover:text-neutral-900'}`}
          >
            <Icon width={16} height={16} /> {label}
          </button>
        ))}
      </div>

      <div className="py-6">
        {tab === 'photos' && (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div data-studio-guide="photo-filters" role="group" aria-label="Lọc ảnh" className="flex flex-wrap gap-1.5">
                {(Object.keys(FILTER_LABEL) as PhotoFilter[]).map((f) => {
                  const count = data.photos.filter((photo) => matches(photo, f, unresolvedPhotoIds)).length;
                  if (f === 'prints' && filter !== f && data.gatePhotoCount === 0 && data.tablePhotoCount === 0 && count === 0) return null;
                  const Icon = FILTER_ICON[f];
                  return (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={filter === f}
                      onClick={() => setFilter(f)}
                      className={`${chip(filter === f)} px-2.5 sm:px-3.5`}
                    >
                      <Icon width={14} height={14} /> {FILTER_LABEL[f]} {f !== 'unresolved' || unresolved ? (
                        <span className="text-xs opacity-60">{count}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <PhotoSort value={sort} onChange={setSort} />
            </div>
            {filter === 'unresolved' && !unresolved ? (
              <p className="py-16 text-center text-sm text-neutral-500" role="status">
                {comments.isError ? 'Không tải được góp ý.' : 'Đang tải góp ý…'}
              </p>
            ) : visible.length === 0 ? (
              <p className="py-16 text-center text-sm text-neutral-400">
                {data.photoCount === 0
                  ? storageLocked ? 'Album không có ảnh.' : 'Album chưa có ảnh. Vào tab Upload để thêm ảnh.'
                  : 'Không có ảnh nào khớp bộ lọc.'}
              </p>
            ) : (
              <MasonryGrid
                items={visible}
                getKey={(p) => p.id}
                columns={(w) => columnCount(w, 200, 8)}
                gap={8}
                itemClassName="[content-visibility:auto]"
                renderItem={(p) => (
                  <div className="group relative h-full w-full overflow-hidden rounded-photo bg-neutral-200">
                    <button
                      type="button"
                      className="grid h-full w-full place-items-center"
                      aria-label={`${p.thumbUrl ? 'Xem ảnh' : 'Xem thông tin ảnh'} ${p.fileName}`}
                      onClick={() => setPhoto(p.id)}
                    >
                      {p.thumbUrl ? (
                        <img
                          src={p.thumbUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImageIcon width={32} height={32} className="text-neutral-500" />
                      )}
                    </button>
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/20" />
                    {p.edited && <EditedBadge />}
                    <span className="pointer-events-none absolute right-2.5 top-2.5 max-w-[60%] truncate text-[11px] font-medium text-white drop-shadow">
                      {p.fileName}
                    </span>
                    {isPrintPhoto(p) && (
                      <div className="pointer-events-none absolute left-2 top-8 flex max-w-[calc(100%-1rem)] flex-wrap gap-1">
                        {printOptions.filter(({ flag }) => p[flag]).map(({ kind, label }) => (
                          <PrintBadge key={kind} kind={kind} label={label} />
                        ))}
                      </div>
                    )}
                    <TileFooter pickedCount={p.pickedBy.length} commentCount={p.commentCount} reserveRight={!storageLocked} />
                    {!storageLocked && (
                      <button type="button"
                        className="pointer-events-none absolute bottom-2 right-2 z-10 grid size-9 translate-y-1.5 place-items-center rounded-full bg-[#0a0a0a]/75 text-white opacity-0 transition-[opacity,translate,background-color] duration-200 ease-out group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 hover:bg-[#0a0a0a] focus-visible:pointer-events-auto focus-visible:translate-y-0 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white motion-reduce:transition-none [@media(hover:none)]:hidden"
                        aria-label={`Tải bản chỉnh sửa cho ${p.fileName}`} title="Tải bản chỉnh sửa"
                        onClick={() => setEditedUpload({ photoId: p.id })}>
                        <UploadIcon width={17} height={17} />
                      </button>
                    )}
                  </div>
                )}
              />
            )}
          </>
        )}
        {tab === 'upload' && <UploadPanel album={data} uploader={uploader} />}
        {tab === 'settings' && (
          <div className="flex max-w-2xl flex-col gap-8">
            <section className="rounded-panel bg-surface p-6 shadow-sm ring-1 ring-neutral-900/5">
              <EditAlbumForm key={data.id} album={data} />
            </section>
            <section className="rounded-panel bg-red-50/60 p-6 ring-1 ring-red-100">
              <h2 className="font-semibold text-red-700">Xoá album</h2>
              <p className="mb-4 mt-1 text-sm text-neutral-600">Xoá toàn bộ ảnh, lượt chọn và góp ý. Link khách sẽ không mở được nữa.</p>
              <button type="button" className={`${btn.secondary} bg-surface text-red-700 ring-1 ring-red-200 hover:bg-red-50`} onClick={() => setConfirm('delete')}>
                <TrashIcon width={16} height={16} /> Xoá album
              </button>
            </section>
          </div>
        )}
      </div>

      {openPhotoId && data.photos.some((p) => p.id === openPhotoId) && (
        <StudioPhotoViewer
          initiallyShowComments={params.get('comments') === '1'}
          album={data}
          comments={comments.data ?? []}
          order={(visible.some((p) => p.id === openPhotoId) ? visible : sortedPhotos).map((p) => p.id)}
          photoId={openPhotoId}
          coverBusy={savingCover}
          onUploadEdited={storageLocked ? undefined : (photoId) => setEditedUpload({ photoId })}
          onSetCover={(id) => {
            setPhoto(null, true);
            previewCover(id);
          }}
          onNavigate={(id) => setPhoto(id, true)}
          onClose={() => setPhoto(null)}
        />
      )}

      {editedUploadPhoto && (
        <SingleEditedUploadDialog photo={editedUploadPhoto}
          item={uploader.items.find((item) => item.id === editedUpload?.itemId)}
          onRetry={uploader.retry}
          onClose={() => setEditedUpload(undefined)}
          onUpload={(file) => {
            const [itemId] = uploader.add([file], { kind: 'EDITED', originalPhotoId: editedUploadPhoto.id });
            if (itemId) setEditedUpload({ photoId: editedUploadPhoto.id, itemId });
          }} />
      )}

      <ExportDialog open={exporting} album={data} comments={comments.data ?? []} onClose={() => setExporting(false)} />

      {!storageLocked && coverPickerAlbumId === albumId && (
        <AlbumCoverPicker
          photos={data.photos}
          coverPhotoId={data.coverPhotoId}
          onSelect={previewCover}
          onClose={() => setCoverPickerAlbumId(null)}
        />
      )}

      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingCopy?.confirm ?? ''}
        confirmLabel={pendingCopy?.label ?? ''}
        confirmIcon={<CheckIcon width={16} height={16} />}
        busy={transition.isPending}
        onConfirm={() => pendingAction && pendingCopy && transition.mutate({ action: pendingAction, copy: pendingCopy })}
        onCancel={() => setConfirm(null)}
      >
        {pendingCopy?.detail}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === 'delete'}
        title={`Xoá album “${data.title}”?`}
        confirmLabel="Xoá vĩnh viễn"
        confirmIcon={<TrashIcon width={16} height={16} />}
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

function matches(p: StudioPhoto, f: PhotoFilter, unresolvedPhotoIds: ReadonlySet<string>): boolean {
  switch (f) {
    case 'all':
      return true;
    case 'picked':
      return p.pickedBy.length > 0;
    case 'prints':
      return isPrintPhoto(p);
    case 'commented':
      return p.commentCount > 0;
    case 'unresolved':
      return unresolvedPhotoIds.has(p.id);
    case 'edited':
      return p.edited !== null;
    case 'missing-edit':
      return p.pickedBy.length > 0 && p.edited === null;
  }
}


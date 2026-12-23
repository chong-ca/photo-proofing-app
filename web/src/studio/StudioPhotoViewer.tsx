import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { COMMENT_BODY_MAX, type AlbumDetail, type Comment, type StudioComment } from '@trap-anh/shared';
import { albumCommentsKey, albumKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { BeforeAfter } from '../ui/BeforeAfter';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CommentComposer, CommentHeader, CommentItem, CommentsEmpty } from '../ui/comments/Comments';
import { useEscapeLayer } from '../ui/escape-stack';
import { ChatIcon, CheckIcon, CloseIcon, CompareIcon, HeartIcon, ImageIcon, TrashIcon, UndoIcon, UploadIcon } from '../ui/icons';
import { PrintBadge } from '../ui/photo/TileBadges';
import { useToast } from '../ui/toast';
import { useNow } from '../ui/use-now';
import { SWIPE_PX, useZoomPan } from '../ui/viewer/use-zoom-pan';
import { fitPreviewUrl, useViewerPhotos } from '../ui/viewer/use-viewer-photos';
import { trapViewerTab, useViewerFocus } from '../ui/viewer/use-viewer-focus';
import { useViewerViewport, viewerCommentsClass, viewerViewportClass } from '../ui/viewer/use-viewer-viewport';
import { ViewerImage, viewerPhotoClass, viewerPhotoHeight } from '../ui/viewer/ViewerImage';
import { barIcon, ViewerActionBar, ViewerNav, ViewerTopBar, ZoomLayer } from '../ui/viewer/ViewerChrome';
import { DrawingLayer } from '../album/DrawingLayer';
import { printOptions } from '../album/print-photos';
import { STORAGE_CLEANUP_LABEL } from './status';

interface ViewerProps {
  album: AlbumDetail;
  comments: StudioComment[];
  order: string[];
  photoId: string;
  coverBusy: boolean;
  onSetCover: (id: string) => void;
  onUploadEdited?: ((id: string) => void) | undefined;
  initiallyShowComments?: boolean;
  onNavigate: (photoId: string) => void;
  onClose: () => void;
}

// Màn rộng có chỗ đặt khung góp ý cạnh ảnh nên mở sẵn; điện thoại thì để ảnh chiếm hết.
const wideScreen = () => typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 768px)').matches;

export function StudioPhotoViewer({ album, comments, order, photoId, coverBusy, onSetCover, onUploadEdited, onNavigate, onClose, initiallyShowComments }: ViewerProps) {
  // Giữ trạng thái đóng / mở góp ý khi chuyển ảnh; phần còn lại làm mới theo từng ảnh.
  const [commentsOpen, setCommentsOpen] = useState(() => initiallyShowComments === true || wideScreen());
  const [activePhotoId, setActivePhotoId] = useState(photoId);
  const [shown, setShown] = useState<Comment | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [compare, setCompare] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLDivElement>(null);

  if (activePhotoId !== photoId) {
    setActivePhotoId(photoId);
    setShown(null);
    setConfirmDelete(false);
    setCompare(true);
  }

  const { index, photo, prevId, nextId, mobile } = useViewerPhotos(album.photos, order, photoId);
  const viewerRef = useViewerViewport(commentsOpen && Boolean(photo));
  useViewerFocus(viewerRef, Boolean(photo));
  const names = new Map(album.choosers.map((c) => [c.id, c.displayName]));
  const photoComments = comments.filter((c) => c.photoId === photoId);
  const hasPreview = Boolean(photo?.previewUrl);
  const fitPreview = photo && fitPreviewUrl(photo, mobile);
  const editedPreview = photo?.edited && fitPreviewUrl(photo.edited, mobile);
  const showCompare = Boolean(editedPreview) && compare;

  // Đang so sánh thì kéo ngang là kéo thanh so sánh, không phải phóng hay chuyển ảnh.
  const zoom = useZoomPan({
    photoId,
    stageRef,
    imageRef,
    zoomable: hasPreview && !showCompare,
    swipeable: !showCompare,
    onSwipeEnd: (dx) => {
      if (dx > SWIPE_PX && prevId) onNavigate(prevId);
      else if (dx < -SWIPE_PX && nextId) onNavigate(nextId);
    },
  });

  useEscapeLayer(true, onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target instanceof Element && e.target.closest('input, textarea, select'))) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]:not([data-photo-viewer])')) return;
      if (e.key === 'ArrowLeft' && prevId) onNavigate(prevId);
      if (e.key === 'ArrowRight' && nextId) onNavigate(nextId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prevId, nextId, onNavigate]);

  if (!photo) return null;

  const printLabels = printOptions.filter(({ flag }) => photo[flag]);
  const pickedNames = photo.pickedBy.map((id) => names.get(id) ?? '?');
  const isCover = album.coverPhotoId === photo.id;
  const coverLabel = isCover ? 'Đang là ảnh bìa' : 'Đặt làm ảnh bìa';

  return (
    <div ref={viewerRef} data-photo-viewer="" role="dialog" aria-modal="true" tabIndex={-1} onKeyDown={trapViewerTab} aria-label={`Ảnh ${photo.fileName}`} className={`${viewerViewportClass} z-40 flex animate-fade-in flex-col bg-[#0a0a0a] text-white md:flex-row`}>
      <div className="group/viewer relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <ViewerTopBar fileName={photo.fileName} index={index} total={order.length} onClose={onClose} zoom={hasPreview && !showCompare ? zoom : undefined} />

        <div
          ref={stageRef}
          className={`relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden px-2 ${viewerPhotoHeight(commentsOpen)} ${
            zoom.zoomed ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
          {...zoom.stageHandlers}
        >
          {fitPreview && showCompare && editedPreview ? (
            <BeforeAfter
              key={photo.id}
              before={fitPreview}
              beforeFallback={photo.previewUrl}
              beforeThumbnail={photo.thumbUrl}
              after={editedPreview}
              afterFallback={photo.edited?.previewUrl}
              afterThumbnail={photo.edited?.thumbUrl}
              alt={photo.fileName}
              width={photo.width}
              height={photo.height}
            />
          ) : fitPreview ? (
            <ZoomLayer zoom={zoom} imageRef={imageRef} width={photo.width} height={photo.height}>
              <ViewerImage
                src={fitPreview}
                fallbackSrc={photo.previewUrl}
                zoomSrc={zoom.zoomed ? photo.previewUrl ?? undefined : undefined}
                thumbnail={photo.thumbUrl}
                alt={photo.fileName}
                width={photo.width}
                height={photo.height}
                className={viewerPhotoClass}
              />
              {shown?.drawing && <DrawingLayer strokes={shown.drawing} />}
            </ZoomLayer>
          ) : (
            <p className="px-10 text-center text-sm text-white/75">
              {album.storageCleanup ? STORAGE_CLEANUP_LABEL[album.storageCleanup.state] : 'Ảnh không còn trong kho'}
            </p>
          )}
          <ViewerNav prevId={prevId} nextId={nextId} onNavigate={onNavigate} showOnMobile={showCompare} />
        </div>

        {printLabels.length > 0 && (
          <div role="group" aria-label="Ảnh in" className="flex flex-wrap justify-center gap-1.5 px-2 py-1.5">
            {printLabels.map(({ kind, label }) => <PrintBadge key={kind} kind={kind} label={label} />)}
          </div>
        )}
        <ViewerActionBar>
          <span
            role="img"
            aria-label={pickedNames.length > 0 ? `${pickedNames.join(', ')} đã chọn` : 'Khách chưa chọn ảnh này'}
            title={pickedNames.length > 0 ? `${pickedNames.join(', ')} đã chọn` : 'Khách chưa chọn ảnh này'}
            className={`mr-auto inline-flex h-12 items-center gap-1.5 px-2 ${pickedNames.length > 0 ? 'text-rose-500' : 'text-white/35'}`}
          >
            <HeartIcon filled={pickedNames.length > 0} width={28} height={28} />
            {pickedNames.length > 0 && <span className="text-sm font-medium tabular-nums text-white">{pickedNames.length}</span>}
          </span>
          {onUploadEdited && (
            <button type="button" aria-label="Tải bản chỉnh sửa" title="Tải bản chỉnh sửa"
              className={`${barIcon} pointer-events-none translate-y-1.5 text-white opacity-0 duration-200 ease-out group-hover/viewer:pointer-events-auto group-hover/viewer:translate-y-0 group-hover/viewer:opacity-100 hover:bg-white/10 focus-visible:pointer-events-auto focus-visible:translate-y-0 focus-visible:opacity-100 motion-reduce:transition-none [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100`}
              onClick={() => onUploadEdited(photo.id)}>
              <UploadIcon width={24} height={24} />
            </button>
          )}
          {editedPreview && (
            <button
              type="button"
              aria-label="So sánh trước/sau"
              aria-pressed={compare}
              title="So sánh trước/sau"
              onClick={() => setCompare((c) => !c)}
              className={`${barIcon} ${compare ? 'bg-white/15 text-white' : 'text-white hover:bg-white/10'}`}
            >
              <CompareIcon width={26} height={26} />
            </button>
          )}
          <button
            type="button"
            aria-label={`Góp ý (${photoComments.length})`}
            aria-expanded={commentsOpen}
            title="Góp ý"
            onClick={() => setCommentsOpen(!commentsOpen)}
            className={`${barIcon} gap-1 text-white hover:bg-white/10 ${photoComments.length > 0 ? 'w-auto px-3' : ''}`}
          >
            <ChatIcon width={28} height={28} fill={commentsOpen ? 'currentColor' : 'none'} />
            {photoComments.length > 0 && <span className="text-sm font-medium tabular-nums">{photoComments.length}</span>}
          </button>
          <span className="group relative inline-flex">
            <button
              type="button"
              aria-label={coverLabel}
              disabled={!hasPreview || isCover || coverBusy}
              onClick={() => onSetCover(photo.id)}
              className={`${barIcon} hover:bg-white/10 disabled:hover:bg-transparent ${isCover ? 'text-emerald-400' : 'text-white'}`}
            >
              {isCover ? <CheckIcon width={26} height={26} /> : <ImageIcon width={26} height={26} />}
            </button>
            <span aria-hidden="true" className="pointer-events-none absolute bottom-full right-0 z-10 mb-2 whitespace-nowrap rounded-sm bg-[#262626] px-2 py-1 text-xs text-white opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
              {coverLabel}
            </span>
          </span>
          <button
            type="button"
            aria-label="Xoá ảnh"
            title="Xoá ảnh"
            onClick={() => setConfirmDelete(true)}
            className={`${barIcon} text-white hover:bg-red-500/20 hover:text-red-400`}
          >
            <TrashIcon width={26} height={26} />
          </button>
        </ViewerActionBar>
      </div>

      <aside
        hidden={!commentsOpen}
        className={`${commentsOpen ? 'flex animate-sheet-in' : 'hidden'} ${viewerCommentsClass}`}
      >
        <StudioViewerComments
          key={photo.id}
          open={commentsOpen}
          albumId={album.id}
          photoId={photo.id}
          photoComments={photoComments}
          shownId={shown?.id}
          onShowDrawing={hasPreview ? (comment) => {
            // Nét vẽ của khách nằm trên ảnh gốc.
            setCompare(false);
            setShown(comment);
          } : undefined}
          onClose={() => setCommentsOpen(false)}
        />
      </aside>

      {confirmDelete && (
        <RemoveViewerPhoto
          key={photo.id}
          albumId={album.id}
          photo={photo}
          onCancel={() => setConfirmDelete(false)}
          onRemoved={() => {
            setConfirmDelete(false);
            const neighbor = nextId ?? prevId;
            if (neighbor) onNavigate(neighbor);
            else onClose();
          }}
        />
      )}
    </div>
  );
}

interface StudioViewerCommentsProps {
  open: boolean;
  albumId: string;
  photoId: string;
  photoComments: StudioComment[];
  shownId: string | undefined;
  onShowDrawing: ((comment: Comment | null) => void) | undefined;
  onClose: () => void;
}

function StudioViewerComments({ open, albumId, photoId, photoComments, shownId, onShowDrawing, onClose }: StudioViewerCommentsProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const now = useNow(60_000);
  const [reply, setReply] = useState('');
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const authors = new Map(photoComments.map((c) => [c.id, c.author.name]));
  const replyToName = replyToId ? authors.get(replyToId) : undefined;

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: albumKey(albumId) }),
      qc.invalidateQueries({ queryKey: albumCommentsKey(albumId) }),
    ]);

  const addReply = useMutation({
    mutationFn: (body: string) => studioApi.addComment(albumId, photoId, {
      body,
      ...(replyToId ? { replyToId } : {}),
    }),
    onSuccess: async () => {
      setReply('');
      setReplyToId(null);
      await refresh();
    },
    onError: (err) => toast(errorMessage(err), 'error'),
  });
  const resolveComment = useMutation({
    mutationFn: (comment: StudioComment) =>
      studioApi.setCommentResolution(albumId, comment.id, { resolved: !comment.resolved }),
    onSuccess: async () => qc.invalidateQueries({ queryKey: albumCommentsKey(albumId) }),
    onError: (err) => toast(errorMessage(err), 'error'),
  });
  const removeComment = useMutation({
    mutationFn: (commentId: string) => studioApi.deleteComment(albumId, commentId),
    onSuccess: refresh,
    onError: (err) => toast(errorMessage(err), 'error'),
  });
  if (!open) return null;

  const canSend = reply.trim() !== '' && !addReply.isPending && (!replyToId || Boolean(replyToName));
  return (
    <>
      <CommentHeader count={photoComments.length} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 [&>*:first-child]:mt-4 [&>*:last-child]:mb-4">
        {photoComments.length === 0 && <CommentsEmpty />}
        <ul className="flex flex-col gap-3.5" aria-label="Góp ý">
          {photoComments.map((c) => (
            <CommentItem
              key={c.id}
              comment={c}
              now={now}
              drawingShown={shownId === c.id}
              onToggleDrawing={onShowDrawing ? () => onShowDrawing(shownId === c.id ? null : c) : undefined}
              onDelete={c.mine ? () => removeComment.mutate(c.id) : undefined}
              onReply={c.author.kind === 'chooser' && !addReply.isPending ? () => setReplyToId(c.id) : undefined}
              replying={replyToId === c.id}
              replyToName={c.replyToId ? authors.get(c.replyToId) : undefined}
              deleting={removeComment.isPending}
              extraActions={c.author.kind === 'chooser' && (
                <>
                  {c.resolved && <span className="text-emerald-700">Đã xử lý</span>}
                  <button
                    type="button"
                    disabled={resolveComment.isPending}
                    className="inline-flex min-h-8 items-center gap-1 enabled:hover:text-neutral-900 enabled:hover:underline disabled:opacity-50"
                    onClick={() => resolveComment.mutate(c)}
                  >
                    {c.resolved ? <UndoIcon width={14} height={14} /> : <CheckIcon width={14} height={14} />}
                    {c.resolved ? 'Mở lại' : 'Đánh dấu đã xử lý'}
                  </button>
                </>
              )}
            />
          ))}
        </ul>
      </div>
      <form
        className="min-h-0 overflow-y-auto border-t border-neutral-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) addReply.mutate(reply.trim());
        }}
      >
        {replyToId && (
          <div className="mb-2 flex items-center justify-between gap-3 text-xs text-neutral-600">
            <span>{replyToName ? `Đang trả lời ${replyToName}` : 'Góp ý cần trả lời đã bị xoá'}</span>
            <button type="button" className="inline-flex items-center gap-1 underline" disabled={addReply.isPending} onClick={() => setReplyToId(null)}><CloseIcon width={14} height={14} /> Huỷ trả lời</button>
          </div>
        )}
        <CommentComposer
          label="Trả lời góp ý"
          placeholder="Trả lời khách… (Enter để gửi)"
          value={reply}
          maxLength={COMMENT_BODY_MAX}
          onChange={setReply}
          canSend={canSend}
          sending={addReply.isPending}
        />
      </form>
    </>
  );
}

interface RemoveViewerPhotoProps {
  albumId: string;
  photo: AlbumDetail['photos'][number];
  onCancel: () => void;
  onRemoved: () => void;
}

function RemoveViewerPhoto({ albumId, photo, onCancel, onRemoved }: RemoveViewerPhotoProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const remove = useMutation({
    mutationFn: () => studioApi.removePhoto(albumId, photo.id),
    onSuccess: async () => {
      if (mounted.current) onRemoved();
      await Promise.all([
        qc.invalidateQueries({ queryKey: albumKey(albumId) }),
        qc.invalidateQueries({ queryKey: albumCommentsKey(albumId) }),
      ]);
    },
    onError: (err) => {
      if (mounted.current) onCancel();
      toast(errorMessage(err), 'error');
    },
  });

  return (
    <ConfirmDialog
      open
      title={`Xoá ảnh ${photo.fileName}?`}
      confirmLabel="Xoá ảnh"
      confirmIcon={<TrashIcon width={16} height={16} />}
      danger
      busy={remove.isPending}
      onConfirm={() => remove.mutate()}
      onCancel={onCancel}
    >
      Ảnh, lượt chọn và góp ý của khách trên ảnh này sẽ bị xoá{photo.edited ? ', kèm cả bản chỉnh sửa' : ''}. Không khôi phục được.
    </ConfirmDialog>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { COMMENT_BODY_MAX, type AlbumDetail, type Comment, type StudioComment } from '@trap-anh/shared';
import { albumCommentsKey, albumKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { BeforeAfter } from '../ui/BeforeAfter';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CommentComposer, CommentHeader, CommentItem, CommentsEmpty } from '../ui/comments/Comments';
import { useEscapeLayer } from '../ui/escape-stack';
import { ChatIcon, CheckIcon, CloseIcon, CompareIcon, HeartIcon, ImageIcon, TrashIcon, UndoIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useNow } from '../ui/use-now';
import { SWIPE_PX, useZoomPan } from '../ui/viewer/use-zoom-pan';
import { barIcon, ViewerActionBar, ViewerNav, ViewerTopBar, ZoomLayer } from '../ui/viewer/ViewerChrome';
import { DrawingLayer } from '../album/DrawingLayer';
import { STORAGE_CLEANUP_LABEL } from './status';

interface ViewerProps {
  album: AlbumDetail;
  comments: StudioComment[];
  order: string[];
  photoId: string;
  coverBusy: boolean;
  onSetCover: (id: string) => void;
  initiallyShowComments?: boolean;
  onNavigate: (photoId: string) => void;
  onClose: () => void;
}

// Màn rộng có chỗ đặt khung góp ý cạnh ảnh nên mở sẵn; điện thoại thì để ảnh chiếm hết.
const wideScreen = () => typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 768px)').matches;

export function StudioPhotoViewer(props: ViewerProps) {
  // Giữ trạng thái đóng / mở góp ý khi chuyển ảnh; phần còn lại làm mới theo từng ảnh.
  const [commentsOpen, setCommentsOpen] = useState(() => props.initiallyShowComments === true || wideScreen());
  return <ViewerInner key={props.photoId} {...props} commentsOpen={commentsOpen} onCommentsOpenChange={setCommentsOpen} />;
}

interface InnerProps extends ViewerProps {
  commentsOpen: boolean;
  onCommentsOpenChange: (open: boolean) => void;
}

function ViewerInner({ album, comments, order, photoId, coverBusy, onSetCover, onNavigate, onClose, commentsOpen, onCommentsOpenChange }: InnerProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const now = useNow(60_000);
  const [reply, setReply] = useState('');
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [shown, setShown] = useState<Comment | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [compare, setCompare] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLDivElement>(null);

  const index = order.indexOf(photoId);
  const photo = album.photos.find((p) => p.id === photoId);
  const prevId = index > 0 ? order[index - 1] : undefined;
  const nextId = index >= 0 && index < order.length - 1 ? order[index + 1] : undefined;
  const names = new Map(album.choosers.map((c) => [c.id, c.displayName]));
  const photoComments = comments.filter((c) => c.photoId === photoId);
  const authors = new Map(photoComments.map((c) => [c.id, c.author.name]));
  const replyToName = replyToId ? authors.get(replyToId) : undefined;
  const hasPreview = Boolean(photo?.previewUrl);
  const editedPreview = photo?.edited?.previewUrl;
  const showCompare = Boolean(editedPreview) && compare;

  // Đang so sánh thì kéo ngang là kéo thanh so sánh, không phải phóng hay chuyển ảnh.
  const zoom = useZoomPan({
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
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (e.key === 'ArrowLeft' && prevId) onNavigate(prevId);
      if (e.key === 'ArrowRight' && nextId) onNavigate(nextId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prevId, nextId, onNavigate]);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: albumKey(album.id) }),
      qc.invalidateQueries({ queryKey: albumCommentsKey(album.id) }),
    ]);

  const addReply = useMutation({
    mutationFn: (body: string) => studioApi.addComment(album.id, photoId, {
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
      studioApi.setCommentResolution(album.id, comment.id, { resolved: !comment.resolved }),
    onSuccess: async () => qc.invalidateQueries({ queryKey: albumCommentsKey(album.id) }),
    onError: (err) => toast(errorMessage(err), 'error'),
  });
  const removeComment = useMutation({
    mutationFn: (commentId: string) => studioApi.deleteComment(album.id, commentId),
    onSuccess: refresh,
    onError: (err) => toast(errorMessage(err), 'error'),
  });
  const removePhoto = useMutation({
    mutationFn: () => studioApi.removePhoto(album.id, photoId),
    onSuccess: async () => {
      setConfirmDelete(false);
      // Xoá xong chuyển sang ảnh kế bên thay vì đóng hẳn, để dọn nhiều ảnh liên tiếp cho nhanh.
      if (nextId) onNavigate(nextId);
      else if (prevId) onNavigate(prevId);
      else onClose();
      await refresh();
    },
    onError: (err) => {
      setConfirmDelete(false);
      toast(errorMessage(err), 'error');
    },
  });

  if (!photo) return null;

  const pickedNames = photo.pickedBy.map((id) => names.get(id) ?? '?');
  const isCover = album.coverPhotoId === photo.id;
  const coverLabel = isCover ? 'Đang là ảnh bìa' : 'Đặt làm ảnh bìa';
  const canSend = reply.trim() !== '' && !addReply.isPending && (!replyToId || Boolean(replyToName));
  const imageMaxH = commentsOpen ? 'max-h-[calc(55dvh-7.5rem)] md:max-h-[calc(100dvh-8rem)]' : 'max-h-[calc(100dvh-8rem)]';

  return (
    <div role="dialog" aria-label={`Ảnh ${photo.fileName}`} className="fixed inset-0 z-40 flex animate-fade-in flex-col bg-neutral-950 text-white md:flex-row">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <ViewerTopBar fileName={photo.fileName} index={index} total={order.length} onClose={onClose} zoom={hasPreview && !showCompare ? zoom : undefined} />

        <div
          ref={stageRef}
          className={`relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden px-2 ${
            zoom.zoomed ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
          {...zoom.stageHandlers}
        >
          {photo.previewUrl && showCompare && editedPreview ? (
            <BeforeAfter before={photo.previewUrl} after={editedPreview} alt={photo.fileName} className={imageMaxH} />
          ) : photo.previewUrl ? (
            <ZoomLayer zoom={zoom} imageRef={imageRef}>
              <img
                src={photo.previewUrl}
                alt={photo.fileName}
                width={photo.width || undefined}
                height={photo.height || undefined}
                draggable={false}
                className={`block h-auto w-auto max-w-full select-none rounded-photo object-contain ${imageMaxH}`}
              />
              {shown?.drawing && <DrawingLayer strokes={shown.drawing} />}
            </ZoomLayer>
          ) : (
            <p className="px-10 text-center text-sm text-white/75">
              {album.storageCleanup ? STORAGE_CLEANUP_LABEL[album.storageCleanup.state] : 'Ảnh không còn trong kho'}
            </p>
          )}
          <ViewerNav prevId={prevId} nextId={nextId} onNavigate={onNavigate} />
        </div>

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
            onClick={() => onCommentsOpenChange(!commentsOpen)}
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
            <span aria-hidden="true" className="pointer-events-none absolute bottom-full right-0 z-10 mb-2 whitespace-nowrap rounded-sm bg-neutral-800 px-2 py-1 text-xs text-white opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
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

      {commentsOpen && (
        <aside className="flex max-h-[45dvh] min-h-0 animate-sheet-in flex-col rounded-t-panel bg-white text-neutral-900 md:max-h-none md:w-96 md:rounded-none">
          <CommentHeader count={photoComments.length} onClose={() => onCommentsOpenChange(false)} />
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {photoComments.length === 0 && <CommentsEmpty />}
            <ul className="flex flex-col gap-3.5" aria-label="Góp ý">
              {photoComments.map((c) => (
                <CommentItem
                  key={c.id}
                  comment={c}
                  now={now}
                  drawingShown={shown?.id === c.id}
                  onToggleDrawing={hasPreview ? () => {
                    // Nét vẽ của khách nằm trên ảnh gốc, nên tắt so sánh để thấy đúng chỗ.
                    setCompare(false);
                    setShown(shown?.id === c.id ? null : c);
                  } : undefined}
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
            className="border-t border-neutral-100 px-4 py-3"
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
        </aside>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={`Xoá ảnh ${photo.fileName}?`}
        confirmLabel="Xoá ảnh"
        confirmIcon={<TrashIcon width={16} height={16} />}
        danger
        busy={removePhoto.isPending}
        onConfirm={() => removePhoto.mutate()}
        onCancel={() => setConfirmDelete(false)}
      >
        Ảnh, lượt chọn và góp ý của khách trên ảnh này sẽ bị xoá{photo.edited ? ', kèm cả bản chỉnh sửa' : ''}. Không khôi phục được.
      </ConfirmDialog>
    </div>
  );
}

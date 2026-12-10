import { useEffect, useRef, useState } from 'react';
import { DRAWING_STROKES_MAX, type Comment, type PublicAlbum } from '@trap-anh/shared';
import { publicApi } from '../api/public';
import { BeforeAfter } from '../ui/BeforeAfter';
import { useEscapeLayer } from '../ui/escape-stack';
import { FlyingHeart } from '../ui/FlyingHeart';
import { ChatIcon, DownloadIcon, HeartIcon, PencilIcon } from '../ui/icons';
import { isControl, SWIPE_PX, useZoomPan } from '../ui/viewer/use-zoom-pan';
import { barIcon, ViewerActionBar, ViewerNav, ViewerTopBar, ZoomLayer } from '../ui/viewer/ViewerChrome';
import { useToast } from '../ui/toast';
import { CommentPanel, type DraftDrawing } from './CommentPanel';
import { DrawingLayer } from './DrawingLayer';
import { ProofReviewActions } from './ProofReviewActions';

interface LightboxProps {
  token: string;
  album: PublicAlbum;
  order: string[];
  photoId: string;
  focusCommentId?: string | null;
  onNavigate: (photoId: string) => void;
  onClose: () => void;
  onTogglePick: (photoId: string) => void;
  onNeedName: () => void;
}

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;
const EMPTY_DRAFT: DraftDrawing = { active: false, strokes: [] };

export function Lightbox(props: LightboxProps) {
  // Đổi ảnh thì bỏ nét vẽ nháp, nét đang xem và mức phóng của ảnh trước.
  return <LightboxInner key={props.photoId} {...props} />;
}

function LightboxInner({ token, album, order, photoId, focusCommentId = null, onNavigate, onClose, onTogglePick, onNeedName }: LightboxProps) {
  const toast = useToast();
  const [draft, setDraft] = useState<DraftDrawing>(EMPTY_DRAFT);
  const [shown, setShown] = useState<Comment | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(() => Boolean(focusCommentId));
  // Ảnh xem lớn tải chậm hơn ảnh nhỏ ở lưới (đã có sẵn trong cache): hiện ảnh nhỏ trước để chuyển ảnh không bị nháy đen.
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLDivElement>(null);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  const lastLikeAt = useRef(Number.NEGATIVE_INFINITY);
  const [burst, setBurst] = useState(0);

  const index = order.indexOf(photoId);
  const photo = album.photos.find((p) => p.id === photoId);
  const editedPreview = photo?.proofReview?.previewUrl ?? photo?.edited?.previewUrl;
  const prevId = index > 0 ? order[index - 1] : undefined;
  const nextId = index >= 0 && index < order.length - 1 ? order[index + 1] : undefined;
  const meId = album.me?.id ?? null;
  const mine = meId !== null && (photo?.pickedBy.includes(meId) ?? false);
  // Ảnh có bản sửa dùng thanh kéo so sánh, còn lúc vẽ thì nét vẽ phải khớp ảnh gốc: hai lúc đó không phóng.
  const zoomable = photo !== undefined && !editedPreview && !draft.active;

  // Lớp vẽ nằm trên lightbox: Esc lúc đang vẽ chỉ thoát chế độ vẽ, chưa đóng ảnh.
  useEscapeLayer(true, onClose);
  useEscapeLayer(draft.active, () => setDraft((d) => ({ ...d, active: false })));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (e.key === 'ArrowLeft' && prevId) onNavigate(prevId);
      else if (e.key === 'ArrowRight' && nextId) onNavigate(nextId);
      else if ((e.key === ' ' || e.key.toLowerCase() === 'p') && album.selectionOpen) {
        e.preventDefault();
        if (album.me) setBurst((b) => mine ? 0 : b + 1);
        onTogglePick(photoId);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prevId, nextId, photoId, album.selectionOpen, album.me, mine, onNavigate, onTogglePick]);

  useEffect(() => {
    // Tải trước ảnh kề bên để bấm qua lại không phải chờ.
    for (const id of [prevId, nextId]) {
      const p = id ? album.photos.find((x) => x.id === id) : undefined;
      if (p) new Image().src = p.previewUrl;
    }
  }, [prevId, nextId, album.photos]);

  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  // Ảnh đang vẽ hay có thanh so sánh thì kéo ngang không phải là vuốt chuyển ảnh.
  const zoom = useZoomPan({
    stageRef,
    imageRef,
    zoomable,
    swipeable: !draft.active && !editedPreview,
    onSwipeEnd: (dx, e) => {
      if (dx > SWIPE_PX && prevId) onNavigate(prevId);
      else if (dx < -SWIPE_PX && nextId) onNavigate(nextId);
      else detectDoubleTap(e);
    },
    onPanEnd: (e) => detectDoubleTap(e),
  });

  if (!photo) return null;

  const canLikeByGesture = album.selectionOpen && !draft.active && !photo.edited;
  // Như Instagram: chạm đúp chỉ thả tim, không bỏ tim. Muốn bỏ thì bấm nút tim.
  const likeByGesture = (at: number) => {
    if (!canLikeByGesture) return;
    // Trên điện thoại trình duyệt có thể bắn cả double-tap tự bắt lẫn dblclick: chỉ tính một lần.
    if (at - lastLikeAt.current < 500) return;
    lastLikeAt.current = at;
    if (album.me) setBurst((b) => b + 1);
    if (!mine) onTogglePick(photo.id);
  };
  const togglePick = () => {
    if (album.me) setBurst((b) => mine ? 0 : b + 1);
    onTogglePick(photo.id);
  };
  function detectDoubleTap(e: React.PointerEvent) {
    if (e.pointerType !== 'touch') return;
    const prev = lastTap.current;
    const at = e.timeStamp;
    if (prev && at - prev.at < DOUBLE_TAP_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < DOUBLE_TAP_PX) {
      lastTap.current = null;
      likeByGesture(at);
    } else {
      lastTap.current = { at, x: e.clientX, y: e.clientY };
    }
  }

  const changeDraft = (d: DraftDrawing) => {
    if (d.active) zoom.clear();
    setDraft(d);
  };
  const toggleDrawing = () => {
    // Vẽ là để kèm góp ý: mở luôn khung góp ý để thấy số nét và nút gửi.
    if (!draft.active) setCommentsOpen(true);
    changeDraft({ ...draft, active: !draft.active });
  };
  const addStroke = (stroke: DraftDrawing['strokes'][number]) => {
    if (draft.strokes.length >= DRAWING_STROKES_MAX) {
      toast(`Tối đa ${DRAWING_STROKES_MAX} nét vẽ cho một góp ý`, 'error');
      return;
    }
    setDraft((d) => ({ ...d, strokes: [...d.strokes, stroke] }));
  };
  // Màn hẹp: góp ý mở thành tấm dưới, ảnh thu lại phần còn trống.
  const imageMaxH = commentsOpen
    ? 'max-h-[calc(55dvh-7.5rem)] md:max-h-[calc(100dvh-8rem)]'
    : 'max-h-[calc(100dvh-8rem)]';

  return (
    <div
      role="dialog"
      aria-label={`Ảnh ${photo.fileName}`}
      className="fixed inset-0 z-40 flex animate-fade-in flex-col bg-neutral-950 text-white md:flex-row"
    >
      <div className="relative flex min-h-0 flex-1 flex-col">
        <ViewerTopBar fileName={photo.fileName} index={index} total={order.length} onClose={onClose} zoom={zoomable ? zoom : undefined} />

        <div
          ref={stageRef}
          className={`relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden px-2 ${
            zoom.zoomed ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
          onDoubleClick={(e) => {
            if (!isControl(e.target)) likeByGesture(e.timeStamp);
          }}
          {...zoom.stageHandlers}
        >
          {editedPreview ? (
            <BeforeAfter before={photo.previewUrl} after={editedPreview} alt={photo.fileName} className={imageMaxH} />
          ) : (
            <ZoomLayer zoom={zoom} imageRef={imageRef}>
              {!previewLoaded && (
                <img
                  src={photo.thumbUrl}
                  alt=""
                  data-testid="preview-placeholder"
                  draggable={false}
                  className="absolute inset-0 h-full w-full select-none rounded-photo object-contain"
                />
              )}
              <img
                src={photo.previewUrl}
                alt={photo.fileName}
                width={photo.width || undefined}
                height={photo.height || undefined}
                draggable={false}
                onLoad={() => setPreviewLoaded(true)}
                className={`block h-auto w-auto max-w-full select-none rounded-photo object-contain transition-opacity duration-200 ${imageMaxH} ${
                  previewLoaded ? 'opacity-100' : 'opacity-0'
                }`}
              />
              {draft.active || draft.strokes.length > 0 ? (
                <DrawingLayer strokes={draft.strokes} {...(draft.active ? { onAddStroke: addStroke } : {})} />
              ) : (
                shown?.drawing && <DrawingLayer strokes={shown.drawing} />
              )}
            </ZoomLayer>
          )}
          {burst > 0 && <FlyingHeart key={burst} className="w-[clamp(5rem,15vw,7rem)]" />}
          <ViewerNav prevId={prevId} nextId={nextId} onNavigate={onNavigate} />
          {draft.active && (
            <p className="absolute inset-x-0 top-2 text-center text-xs text-white/80">
              Vẽ khoanh vùng cần sửa · Esc để thôi vẽ
            </p>
          )}
        </div>

        {photo.proofReview && (
          <ProofReviewActions key={photo.proofReview.editedPhotoId} token={token} proof={photo.proofReview} onNeedName={onNeedName} />
        )}

        <ViewerActionBar>
          {album.selectionOpen && (
            <button
              type="button"
              aria-label={mine ? 'Đã chọn' : 'Chọn ảnh'}
              aria-pressed={mine}
              title={mine ? 'Bỏ chọn' : 'Chọn ảnh'}
              onClick={togglePick}
              className={`${barIcon} ${mine ? 'text-rose-500' : 'text-white hover:bg-white/10'}`}
            >
              <HeartIcon filled={mine} width={28} height={28} className={`relative ${mine ? 'animate-heart-pop' : ''}`} />
            </button>
          )}
          <button
            type="button"
            aria-label={`Góp ý (${photo.commentCount})`}
            aria-expanded={commentsOpen}
            title="Góp ý"
            onClick={() => setCommentsOpen((o) => !o)}
            className={`${barIcon} gap-1 text-white hover:bg-white/10 ${photo.commentCount > 0 ? 'w-auto px-3' : ''}`}
          >
            <ChatIcon width={28} height={28} fill={commentsOpen ? 'currentColor' : 'none'} />
            {photo.commentCount > 0 && <span className="text-sm font-medium tabular-nums">{photo.commentCount}</span>}
          </button>
          {album.selectionOpen && !photo.edited && (
            <button
              type="button"
              aria-pressed={draft.active}
              aria-label={draft.active ? 'Xong vẽ' : 'Vẽ lên ảnh'}
              title={draft.active ? 'Xong vẽ' : 'Vẽ khoanh vùng lên ảnh'}
              onClick={toggleDrawing}
              className={`${barIcon} ${draft.active ? 'bg-rose-500 text-white' : 'text-white hover:bg-white/10'}`}
            >
              <PencilIcon width={26} height={26} />
            </button>
          )}
          {album.allowDownload && !photo.proofReview && (
            <a
              href={publicApi.photoDownloadUrl(token, photo.id)}
              download
              aria-label="Tải ảnh này"
              title="Tải ảnh"
              className={`${barIcon} text-white hover:bg-white/10`}
            >
              <DownloadIcon width={28} height={28} />
            </a>
          )}
        </ViewerActionBar>
      </div>

      {commentsOpen && (
        <aside className="flex max-h-[45dvh] min-h-0 animate-sheet-in flex-col rounded-t-panel bg-white text-neutral-900 md:max-h-none md:w-96 md:rounded-none">
          <CommentPanel
            focusCommentId={focusCommentId}
            token={token}
            album={album}
            photoId={photo.id}
            draft={draft}
            onDraftChange={changeDraft}
            shownDrawingId={shown?.id ?? null}
            onShowDrawing={setShown}
            onNeedName={onNeedName}
            onClose={() => {
              setCommentsOpen(false);
              setDraft(EMPTY_DRAFT);
              setShown(null);
            }}
          />
        </aside>
      )}
    </div>
  );
}

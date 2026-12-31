import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { DRAWING_STROKES_MAX, MAX_PHOTO_EDGE, type Comment, type PrintMark, type PublicAlbum } from '@trap-anh/shared';
import { publicApi } from '../api/public';
import { BeforeAfter } from '../ui/BeforeAfter';
import { useEscapeLayer } from '../ui/escape-stack';
import { FlyingHeart } from '../ui/FlyingHeart';
import { ChatIcon, DownloadIcon, HeartIcon, PencilIcon } from '../ui/icons';
import { isControl, SWIPE_PX, useZoomPan } from '../ui/viewer/use-zoom-pan';
import { fitPreviewUrl, useViewerPhotos } from '../ui/viewer/use-viewer-photos';
import { trapViewerTab, useViewerFocus } from '../ui/viewer/use-viewer-focus';
import { useViewerViewport, viewerCommentsClass, viewerViewportClass } from '../ui/viewer/use-viewer-viewport';
import { barIcon, ViewerActionBar, ViewerNav, ViewerTopBar, ZoomLayer } from '../ui/viewer/ViewerChrome';
import { ViewerSlide } from '../ui/viewer/ViewerSlide';
import { ViewerImage, viewerPhotoClass, viewerPhotoHeight } from '../ui/viewer/ViewerImage';
import { useToast } from '../ui/toast';
import { CommentPanel, type DraftDrawing } from './CommentPanel';
import { DrawingLayer } from './DrawingLayer';
import { uiGuidesEnabled } from '../ui/feature-flags';
import { PhotoGuide, photoGuideSteps, type PhotoGuideStep } from './PhotoGuide';
import { albumPrintOptions } from './print-photos';

interface LightboxProps {
  token: string;
  album: PublicAlbum;
  order: string[];
  photoId: string;
  focusCommentId?: string | null;
  onNavigate: (photoId: string) => void;
  onClose: () => void;
  onTogglePick: (photoId: string) => void;
  picking: boolean;
  onMarkPrint: (photoId: string, mark: PrintMark) => void;
  printing: boolean;
  onNeedName: () => void;
  guideEnabled: boolean;
  onOpenGuide: () => void;
  onCloseGuide: () => void;
}

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;
const EMPTY_DRAFT: DraftDrawing = { active: false, strokes: [] };
const GUIDE_RING = 'ring-2 ring-primary ring-offset-2 ring-offset-[#0a0a0a]';

export function Lightbox({
  token, album, order, photoId, focusCommentId = null, onNavigate, onClose, onTogglePick, picking, onMarkPrint, printing, onNeedName,
  guideEnabled, onOpenGuide, onCloseGuide,
}: LightboxProps) {
  const toast = useToast();
  const guideId = useId();
  const [guideStepId, setGuideStepId] = useState<PhotoGuideStep['id'] | null>(null);
  const [activePhotoId, setActivePhotoId] = useState(photoId);
  const [draft, setDraft] = useState<DraftDrawing>(EMPTY_DRAFT);
  const [shown, setShown] = useState<Comment | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(() => Boolean(focusCommentId));
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLDivElement>(null);
  const lastPointerType = useRef<string | null>(null);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  const lastLikeAt = useRef(Number.NEGATIVE_INFINITY);
  const [burst, setBurst] = useState(0);

  if (activePhotoId !== photoId) {
    setActivePhotoId(photoId);
    setDraft(EMPTY_DRAFT);
    setShown(null);
    setCommentsOpen(Boolean(focusCommentId));
    setBurst(0);
  }

  useLayoutEffect(() => {
    lastTap.current = null;
    lastLikeAt.current = Number.NEGATIVE_INFINITY;
  }, [photoId]);

  const { index, photo, prevId, nextId, mobile } = useViewerPhotos(album.photos, order, photoId);
  const canViewComments = album.closedReason !== 'view-only';
  const showComments = canViewComments && commentsOpen;
  const viewerRef = useViewerViewport(showComments && Boolean(photo));
  useViewerFocus(viewerRef, Boolean(photo));
  const meId = album.me?.id ?? null;
  const mine = meId !== null && (photo?.pickedBy.includes(meId) ?? false);
  const printOptions = albumPrintOptions(album).filter((option) => album.selectionOpen || photo?.[option.flag]);
  const canShowGuide = uiGuidesEnabled() && album.selectionOpen && canViewComments && !focusCommentId;
  const showGuide = canShowGuide && guideEnabled && !draft.active;
  const savedPick = mine && !picking;
  const guideSteps = showGuide ? photoGuideSteps({
    canGesture: !photo?.edited,
    canNavigate: Boolean(nextId ?? prevId),
    printLabels: printOptions.map(({ label }) => label),
    allowDownload: album.allowDownload,
  }) : [];
  const requestedStep = guideSteps.findIndex((step) => step.id === guideStepId);
  const guideIndex = requestedStep >= 0 ? requestedStep : savedPick ? 1 : 0;
  const guideStep = guideSteps[guideIndex];
  const currentGuideStep = guideStep?.id;
  const nextGuideStep = guideSteps[guideIndex + 1];
  const previousGuideStep = guideSteps[guideIndex - 1];

  function navigate(id: string) {
    // Nếu khách làm thử thao tác vuốt, giữ bước hướng dẫn qua ảnh tiếp theo.
    if (currentGuideStep === 'navigate') setGuideStepId('navigate');
    onNavigate(id);
  }
  const navigateFromKeyboard = useEffectEvent(navigate);

  function guideTarget(id: PhotoGuideStep['id']) {
    return currentGuideStep === id ? { className: GUIDE_RING, description: guideId } : {};
  }
  // Ảnh có bản sửa dùng thanh kéo so sánh, còn lúc vẽ thì nét vẽ phải khớp ảnh gốc: hai lúc đó không phóng.
  const zoomable = photo !== undefined && !photo.edited && !draft.active;

  // Lớp vẽ nằm trên lightbox: Esc lúc đang vẽ chỉ thoát chế độ vẽ, chưa đóng ảnh.
  useEscapeLayer(true, onClose);
  useEscapeLayer(draft.active, () => setDraft((d) => ({ ...d, active: false })));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === ' ' && e.target && isControl(e.target)) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]:not([data-photo-viewer])')) return;
      if (e.key === 'ArrowLeft' && prevId) navigateFromKeyboard(prevId);
      else if (e.key === 'ArrowRight' && nextId) navigateFromKeyboard(nextId);
      else if ((e.key === ' ' || e.key.toLowerCase() === 'p') && album.selectionOpen) {
        e.preventDefault();
        setBurst((b) => mine ? 0 : b + 1);
        onTogglePick(photoId);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prevId, nextId, photoId, album.selectionOpen, album.me, mine, onTogglePick]);

  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  // Ảnh đang vẽ hay có thanh so sánh thì kéo ngang không phải là vuốt chuyển ảnh.
  const zoom = useZoomPan({
    photoId,
    stageRef,
    imageRef,
    zoomable,
    swipeable: !draft.active && !photo?.edited,
    onSwipeEnd: (dx) => {
      if (dx > SWIPE_PX && prevId) navigate(prevId);
      else if (dx < -SWIPE_PX && nextId) navigate(nextId);
    },
    onTap: detectDoubleTap,
    onGestureCancel: () => { lastTap.current = null; },
  });

  if (!photo) return null;

  const closeGuide = () => {
    onCloseGuide();
    viewerRef.current?.querySelector<HTMLButtonElement>('[data-viewer-guide-trigger]')?.focus({ preventScroll: true });
  };

  const openGuide = () => {
    setGuideStepId(savedPick ? 'pick' : null);
    onOpenGuide();
  };

  // Bản xem rộng 1600px. Ảnh cũ chưa thu nhỏ có thể nặng tới 50MB nên không dùng để phóng.
  const hasLargerVersion = photo.width > 1600 && Math.max(photo.width, photo.height) <= MAX_PHOTO_EDGE;
  const zoomSrc = album.allowDownload && hasLargerVersion ? publicApi.photoDownloadUrl(token, photo.id) : photo.previewUrl;

  const canLikeByGesture = album.selectionOpen && !draft.active && !photo.edited;
  // Như Instagram: chạm đúp chỉ thả tim, không bỏ tim. Muốn bỏ thì bấm nút tim.
  const likeByGesture = (at: number) => {
    if (!canLikeByGesture) return;
    // Trên điện thoại trình duyệt có thể bắn cả double-tap tự bắt lẫn dblclick: chỉ tính một lần.
    if (at - lastLikeAt.current < 500) return;
    lastLikeAt.current = at;
    setBurst((b) => b + 1);
    if (!mine) onTogglePick(photo.id);
  };
  const togglePick = () => {
    setBurst((b) => mine ? 0 : b + 1);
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
  return (
    <div
      ref={viewerRef}
      data-photo-viewer=""
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      onKeyDown={trapViewerTab}
      aria-label={`Ảnh ${photo.fileName}`}
      className={`${viewerViewportClass} z-40 flex animate-fade-in flex-col bg-[#0a0a0a] text-white md:flex-row`}
    >
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <ViewerTopBar fileName={photo.fileName} index={index} total={order.length} onClose={onClose} onGuide={canShowGuide ? openGuide : undefined} zoom={zoomable ? zoom : undefined} />

        <div
          ref={stageRef}
          className={`relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden px-2 ${viewerPhotoHeight(showComments)} ${
            zoom.zoomed ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
          onDoubleClick={(e) => {
            if (lastPointerType.current !== 'touch' && !isControl(e.target)) likeByGesture(e.timeStamp);
          }}
          {...zoom.stageHandlers}
          onPointerDown={(event) => {
            lastPointerType.current = event.pointerType;
            zoom.stageHandlers.onPointerDown(event);
          }}
        >
          <ViewerSlide photo={photo} index={index} mobile={mobile}>
          {photo.edited ? (
            <BeforeAfter
              key={photo.id}
              before={fitPreviewUrl(photo, mobile)}
              beforeFallback={photo.previewUrl}
              beforeThumbnail={photo.thumbUrl}
              after={fitPreviewUrl(photo.edited, mobile)}
              afterFallback={photo.edited.previewUrl}
              afterThumbnail={photo.edited.thumbUrl}
              alt={photo.fileName}
              width={photo.width}
              height={photo.height}
            />
          ) : (
            <ZoomLayer zoom={zoom} imageRef={imageRef} width={photo.width} height={photo.height}>
              <ViewerImage
                src={fitPreviewUrl(photo, mobile)}
                fallbackSrc={photo.previewUrl}
                zoomSrc={zoom.zoomed ? zoomSrc : undefined}
                thumbnail={photo.thumbUrl}
                alt={photo.fileName}
                width={photo.width}
                height={photo.height}
                className={viewerPhotoClass}
              />
              {draft.active || draft.strokes.length > 0 ? (
                <DrawingLayer key={photo.id} strokes={draft.strokes} {...(draft.active ? { onAddStroke: addStroke } : {})} />
              ) : (
                shown?.drawing && <DrawingLayer strokes={shown.drawing} />
              )}
            </ZoomLayer>
          )}
          </ViewerSlide>
          {burst > 0 && <FlyingHeart key={burst} className="w-[clamp(5rem,15vw,7rem)]" />}
          <ViewerNav prevId={prevId} nextId={nextId} onNavigate={navigate} showOnMobile={Boolean(photo.edited)} />
          {guideStep?.id === 'navigate' && <div aria-hidden="true" className="pointer-events-none absolute inset-1 rounded-panel ring-2 ring-primary ring-inset" />}
          {draft.active && (
            <p className="absolute inset-x-0 top-2 text-center text-xs text-white/80">
              Vẽ khoanh vùng cần sửa · Esc để thôi vẽ
            </p>
          )}
        </div>

        <div className="relative">
          {guideStep && (
            <PhotoGuide
              id={guideId}
              step={guideStep}
              index={guideIndex}
              total={guideSteps.length}
              back={previousGuideStep && (() => setGuideStepId(previousGuideStep.id))}
              advance={guideStep.id === 'pick' && !savedPick && guideStepId === null
                ? undefined
                : nextGuideStep ? () => setGuideStepId(nextGuideStep.id) : closeGuide}
              onClose={closeGuide}
            />
          )}
          {printOptions.length > 0 && (
            <div role="group" aria-label="Chọn ảnh in" className="flex flex-wrap justify-center gap-2 px-2 py-1.5 text-xs">
              {printOptions.map((option) => {
                const selected = Boolean(photo[option.flag]);
                if (!album.selectionOpen) return <span key={option.kind} className="rounded-full bg-white/15 px-3 py-1.5">{option.label}</span>;
                return (
                  <button key={option.kind} type="button" aria-label={option.label} aria-pressed={selected}
                    aria-describedby={guideTarget('print').description}
                    disabled={printing || (!selected && option.count >= option.maximum)}
                    onClick={() => onMarkPrint(photo.id, { kind: option.kind, selected: !selected })}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 font-medium disabled:opacity-50 ${selected ? 'bg-primary-fill text-on-primary-fill' : 'bg-white/10 text-white hover:bg-white/20'} ${guideTarget('print').className ?? ''}`}>
                    {option.label} <span className="tabular-nums">{option.count}/{option.maximum}</span>
                  </button>
                );
              })}
            </div>
          )}
          <ViewerActionBar>
            {album.selectionOpen && (
              <button
                type="button"
                aria-label={mine ? 'Đã chọn' : 'Chọn ảnh'}
                aria-pressed={mine}
                aria-describedby={guideTarget('pick').description}
                title={mine ? 'Bỏ chọn' : 'Chọn ảnh'}
                onClick={togglePick}
                className={`${barIcon} ${mine ? 'text-rose-500' : 'text-white hover:bg-white/10'} ${guideTarget('pick').className ?? ''}`}
              >
                <HeartIcon filled={mine} width={28} height={28} className={`relative ${mine ? 'animate-heart-pop' : ''}`} />
              </button>
            )}
            {canViewComments && (
              <button
                type="button"
                aria-label={`Góp ý (${photo.commentCount})`}
                aria-expanded={commentsOpen}
                aria-describedby={guideTarget('comment').description}
                title="Góp ý"
                onClick={() => setCommentsOpen((o) => !o)}
                className={`${barIcon} gap-1 text-white hover:bg-white/10 ${photo.commentCount > 0 ? 'w-auto px-3' : ''} ${guideTarget('comment').className ?? ''}`}
              >
                <ChatIcon width={28} height={28} fill={commentsOpen ? 'currentColor' : 'none'} />
                {photo.commentCount > 0 && <span className="text-sm font-medium tabular-nums">{photo.commentCount}</span>}
              </button>
            )}
            {album.selectionOpen && !photo.edited && (
              <button
                type="button"
                aria-pressed={draft.active}
                aria-label={draft.active ? 'Xong vẽ' : 'Vẽ lên ảnh'}
                aria-describedby={guideTarget('draw').description}
                title={draft.active ? 'Xong vẽ' : 'Vẽ khoanh vùng lên ảnh'}
                onClick={toggleDrawing}
                className={`${barIcon} ${draft.active ? 'bg-primary-fill text-on-primary-fill' : 'text-white hover:bg-white/10'} ${guideTarget('draw').className ?? ''}`}
              >
                <PencilIcon width={26} height={26} />
              </button>
            )}
            {album.allowDownload && (
              <a
                href={publicApi.photoDownloadUrl(token, photo.id)}
                download
                aria-label="Tải ảnh này"
                aria-describedby={guideTarget('download').description}
                title="Tải ảnh"
                className={`${barIcon} text-white hover:bg-white/10 ${guideTarget('download').className ?? ''}`}
              >
                <DownloadIcon width={28} height={28} />
              </a>
            )}
          </ViewerActionBar>
        </div>
      </div>

      {showComments && (
        <aside className={`flex animate-sheet-in ${viewerCommentsClass}`}>
          <CommentPanel
            key={photo.id}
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

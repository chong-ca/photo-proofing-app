import { useEffect, useRef, useState } from 'react';
import { DRAWING_STROKES_MAX, type Comment, type PublicAlbum } from '@proofing/shared';
import { publicApi } from '../api/public';
import { BeforeAfter } from '../ui/BeforeAfter';
import { useEscapeLayer } from '../ui/escape-stack';
import { HeartBurst } from '../ui/HeartBurst';
import {
  ChatIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  DownloadIcon,
  HeartIcon,
  PencilIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from '../ui/icons';
import { useToast } from '../ui/toast';
import { CommentPanel, type DraftDrawing } from './CommentPanel';
import { DrawingLayer } from './DrawingLayer';
import { clampPan, MAX_ZOOM, MIN_ZOOM, NO_ZOOM, ZOOM_STEP, zoomAt, type Box, type Zoom } from './zoom';

interface LightboxProps {
  token: string;
  album: PublicAlbum;
  order: string[];
  photoId: string;
  onNavigate: (photoId: string) => void;
  onClose: () => void;
  onTogglePick: (photoId: string) => void;
  onNeedName: () => void;
}

interface Point {
  x: number;
  y: number;
}

type Gesture =
  | { kind: 'swipe'; x: number }
  | { kind: 'pan'; start: Point; from: Zoom }
  | { kind: 'pinch'; dist: number; center: Point; from: Zoom };

const SWIPE_PX = 60;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;
// Thả tay khi gần như chưa phóng thì coi như về kích thước gốc, khỏi kẹt ở 1.02x.
const ZOOM_SNAP = 1.05;
const WHEEL_SPEED = 0.0025;
const EMPTY_DRAFT: DraftDrawing = { active: false, strokes: [] };

export function Lightbox(props: LightboxProps) {
  // Đổi ảnh thì bỏ nét vẽ nháp, nét đang xem và mức phóng của ảnh trước.
  return <LightboxInner key={props.photoId} {...props} />;
}

function LightboxInner({ token, album, order, photoId, onNavigate, onClose, onTogglePick, onNeedName }: LightboxProps) {
  const toast = useToast();
  const [draft, setDraft] = useState<DraftDrawing>(EMPTY_DRAFT);
  const [shown, setShown] = useState<Comment | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  // Ảnh xem lớn tải chậm hơn ảnh nhỏ ở lưới (đã có sẵn trong cache): hiện ảnh nhỏ trước để chuyển ảnh không bị nháy đen.
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  const lastLikeAt = useRef(Number.NEGATIVE_INFINITY);
  const [burst, setBurst] = useState(0);
  const [pickBurst, setPickBurst] = useState(0);
  // Bấm nút phóng thì có chuyển động mượt; kéo / pinch / cuộn chuột thì ảnh phải bám tay ngay.
  const [smooth, setSmooth] = useState(false);

  const index = order.indexOf(photoId);
  const photo = album.photos.find((p) => p.id === photoId);
  const prevId = index > 0 ? order[index - 1] : undefined;
  const nextId = index >= 0 && index < order.length - 1 ? order[index + 1] : undefined;
  const meId = album.me?.id ?? null;
  const mine = meId !== null && (photo?.pickedBy.includes(meId) ?? false);
  // Ảnh có bản sửa dùng thanh kéo so sánh, còn lúc vẽ thì nét vẽ phải khớp ảnh gốc: hai lúc đó không phóng.
  const zoomable = photo !== undefined && !photo.edited && !draft.active;
  const zoomed = zoom.scale > MIN_ZOOM;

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
        onTogglePick(photoId);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prevId, nextId, photoId, album.selectionOpen, onNavigate, onTogglePick]);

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

  useEffect(() => {
    // React gắn wheel dạng passive nên không chặn được trang cuộn: phải tự gắn listener.
    const stage = stageRef.current;
    if (!stage || !zoomable) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setSmooth(false);
      const focal = focalPoint(stage, e.clientX, e.clientY);
      const box = imageBox(imageRef.current);
      setZoom((z) => zoomAt(z, z.scale * Math.exp(-e.deltaY * WHEEL_SPEED), focal, box));
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [zoomable]);

  if (!photo) return null;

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
    if (!mine) setPickBurst((b) => b + 1);
    onTogglePick(photo.id);
  };
  // Bấm nhanh nút chuyển ảnh / thanh so sánh không phải là thả tim hay kéo ảnh.
  const onControl = (target: EventTarget) => target instanceof Element && target.closest('button, input, a') !== null;
  const detectDoubleTap = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    const prev = lastTap.current;
    const at = e.timeStamp;
    if (prev && at - prev.at < DOUBLE_TAP_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < DOUBLE_TAP_PX) {
      lastTap.current = null;
      likeByGesture(at);
    } else {
      lastTap.current = { at, x: e.clientX, y: e.clientY };
    }
  };

  const changeDraft = (d: DraftDrawing) => {
    if (d.active) setZoom(NO_ZOOM);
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
  const resetZoom = () => {
    setSmooth(true);
    setZoom(NO_ZOOM);
  };
  const zoomBy = (factor: number) => {
    setSmooth(true);
    setZoom((z) => zoomAt(z, z.scale * factor, { x: 0, y: 0 }, imageBox(imageRef.current)));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (onControl(e.target)) return;
    setSmooth(false);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...pointers.current.values()];
    if (a && b) {
      gesture.current = zoomable
        ? { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), center: midpoint(e.currentTarget, a, b), from: zoom }
        : null;
      return;
    }
    if (zoomed) gesture.current = { kind: 'pan', start: { x: e.clientX, y: e.clientY }, from: zoom };
    // Đang kéo thanh so sánh trước/sau hay đang vẽ thì không coi là vuốt chuyển ảnh.
    else if (!draft.active && !photo.edited) gesture.current = { kind: 'swipe', x: e.clientX };
    else gesture.current = null;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const box = imageBox(imageRef.current);
    if (g?.kind === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b || g.dist === 0) return;
      const center = midpoint(e.currentTarget, a, b);
      const z = zoomAt(g.from, (g.from.scale * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist, g.center, box);
      setZoom(z.scale === MIN_ZOOM ? z : clampPan({ ...z, x: z.x + center.x - g.center.x, y: z.y + center.y - g.center.y }, box));
    } else if (g?.kind === 'pan') {
      setZoom(clampPan({ ...g.from, x: g.from.x + e.clientX - g.start.x, y: g.from.y + e.clientY - g.start.y }, box));
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (g?.kind === 'pinch') {
      // Nhấc một ngón sau khi phóng: chờ nhấc nốt, không chuyển sang kéo để ảnh khỏi giật.
      if (pointers.current.size === 0) {
        gesture.current = null;
        if (zoom.scale < ZOOM_SNAP) setZoom(NO_ZOOM);
      }
      return;
    }
    gesture.current = null;
    if (g?.kind === 'pan') {
      detectDoubleTap(e);
      return;
    }
    if (g?.kind !== 'swipe') return;
    const dx = e.clientX - g.x;
    if (dx > SWIPE_PX && prevId) onNavigate(prevId);
    else if (dx < -SWIPE_PX && nextId) onNavigate(nextId);
    else detectDoubleTap(e);
  };

  const onPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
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
        <div className="flex items-center gap-2 px-3 py-3 text-sm">
          <button type="button" aria-label="Đóng" className="rounded-full bg-white/10 p-2 transition hover:bg-white/20" onClick={onClose}>
            <CloseIcon width={18} height={18} />
          </button>
          <span className="min-w-0 truncate font-medium text-white/90">{photo.fileName}</span>
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {zoomable && (
              <div className="flex items-center rounded-full bg-white/10">
                <button
                  type="button"
                  aria-label="Thu nhỏ"
                  disabled={!zoomed}
                  onClick={() => zoomBy(1 / ZOOM_STEP)}
                  className="rounded-full p-2 transition hover:bg-white/15 disabled:opacity-35 disabled:hover:bg-transparent"
                >
                  <ZoomOutIcon width={17} height={17} />
                </button>
                <button
                  type="button"
                  aria-label="Về kích thước gốc"
                  disabled={!zoomed}
                  onClick={resetZoom}
                  className="min-w-[3.25rem] text-center text-xs tabular-nums text-white/80 disabled:cursor-default"
                >
                  {Math.round(zoom.scale * 100)}%
                </button>
                <button
                  type="button"
                  aria-label="Phóng to"
                  disabled={zoom.scale >= MAX_ZOOM}
                  onClick={() => zoomBy(ZOOM_STEP)}
                  className="rounded-full p-2 transition hover:bg-white/15 disabled:opacity-35 disabled:hover:bg-transparent"
                >
                  <ZoomInIcon width={17} height={17} />
                </button>
              </div>
            )}
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs tabular-nums text-white/70">
              {index + 1}/{order.length}
            </span>
          </div>
        </div>

        <div
          ref={stageRef}
          className={`relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden px-2 ${
            zoomed ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
          onDoubleClick={(e) => {
            if (!onControl(e.target)) likeByGesture(e.timeStamp);
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          {photo.edited ? (
            <BeforeAfter before={photo.previewUrl} after={photo.edited.previewUrl} alt={photo.fileName} className={imageMaxH} />
          ) : (
            <div
              ref={imageRef}
              data-testid="zoom-layer"
              className={`relative ${smooth ? 'transition-transform duration-200 ease-out' : ''}`}
              style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}
            >
              {!previewLoaded && (
                <img
                  src={photo.thumbUrl}
                  alt=""
                  data-testid="preview-placeholder"
                  draggable={false}
                  className="absolute inset-0 h-full w-full select-none rounded-md object-contain"
                />
              )}
              <img
                src={photo.previewUrl}
                alt={photo.fileName}
                width={photo.width || undefined}
                height={photo.height || undefined}
                draggable={false}
                onLoad={() => setPreviewLoaded(true)}
                className={`block h-auto w-auto max-w-full select-none rounded-md object-contain transition-opacity duration-200 ${imageMaxH} ${
                  previewLoaded ? 'opacity-100' : 'opacity-0'
                }`}
              />
              {draft.active || draft.strokes.length > 0 ? (
                <DrawingLayer strokes={draft.strokes} {...(draft.active ? { onAddStroke: addStroke } : {})} />
              ) : (
                shown?.drawing && <DrawingLayer strokes={shown.drawing} />
              )}
            </div>
          )}
          {burst > 0 && (
            <span key={burst} className="pointer-events-none absolute left-1/2 top-1/2 -ml-[55px] -mt-[55px] h-[110px] w-[110px]">
              <HeartBurst size={150} />
              <HeartIcon
                filled
                width={110}
                height={110}
                strokeWidth={0}
                className="relative animate-heart-burst text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.35)]"
              />
            </span>
          )}
          {prevId && (
            <button
              type="button"
              aria-label="Ảnh trước"
              className="absolute left-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/10 p-2.5 backdrop-blur transition hover:bg-white/20 sm:block"
              onClick={() => onNavigate(prevId)}
            >
              <ChevronLeftIcon />
            </button>
          )}
          {nextId && (
            <button
              type="button"
              aria-label="Ảnh sau"
              className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/10 p-2.5 backdrop-blur transition hover:bg-white/20 sm:block"
              onClick={() => onNavigate(nextId)}
            >
              <ChevronRightIcon />
            </button>
          )}
          {draft.active && (
            <p className="absolute inset-x-0 top-2 text-center text-xs text-white/80">
              Vẽ khoanh vùng cần sửa · Esc để thôi vẽ
            </p>
          )}
        </div>

        {/* Dồn phải: vừa tầm ngón cái tay phải khi cầm điện thoại một tay. */}
        <div className="flex items-center justify-end gap-1 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 sm:px-4">
          {album.selectionOpen && (
            <button
              type="button"
              aria-label={mine ? 'Đã chọn' : 'Chọn ảnh'}
              aria-pressed={mine}
              title={mine ? 'Bỏ chọn' : 'Chọn ảnh'}
              onClick={togglePick}
              className={`${barIcon} ${mine ? 'text-rose-500' : 'text-white hover:bg-white/10'}`}
            >
              {pickBurst > 0 && <HeartBurst key={pickBurst} size={34} />}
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
          {album.allowDownload && (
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
        </div>
      </div>

      {commentsOpen && (
        <aside className="flex max-h-[45dvh] min-h-0 animate-sheet-in flex-col rounded-t-xl bg-white text-neutral-900 md:max-h-none md:w-96 md:rounded-none">
          <CommentPanel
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

const barIcon = 'relative inline-flex h-12 w-12 items-center justify-center rounded-full transition active:scale-90';

/** Kích thước ảnh lúc chưa phóng (offset* bỏ qua transform). */
function imageBox(el: HTMLElement | null): Box {
  return { width: el?.offsetWidth ?? 0, height: el?.offsetHeight ?? 0 };
}

/** Toạ độ màn hình đổi sang toạ độ tính từ tâm khung ảnh, trùng gốc transform của ảnh. */
function focalPoint(stage: HTMLElement, clientX: number, clientY: number): Point {
  const r = stage.getBoundingClientRect();
  return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
}

function midpoint(stage: HTMLElement, a: Point, b: Point): Point {
  return focalPoint(stage, (a.x + b.x) / 2, (a.y + b.y) / 2);
}

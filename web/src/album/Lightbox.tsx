import { useEffect, useRef, useState } from 'react';
import { DRAWING_STROKES_MAX, type Comment, type PublicAlbum } from '@proofing/shared';
import { BeforeAfter } from '../ui/BeforeAfter';
import { useEscapeLayer } from '../ui/escape-stack';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, HeartIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { CommentPanel, type DraftDrawing } from './CommentPanel';
import { DrawingLayer } from './DrawingLayer';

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

const SWIPE_PX = 60;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;
const EMPTY_DRAFT: DraftDrawing = { active: false, strokes: [] };

export function Lightbox(props: LightboxProps) {
  // Đổi ảnh thì bỏ nét vẽ nháp và nét đang xem của ảnh trước.
  return <LightboxInner key={props.photoId} {...props} />;
}

function LightboxInner({ token, album, order, photoId, onNavigate, onClose, onTogglePick, onNeedName }: LightboxProps) {
  const toast = useToast();
  const [draft, setDraft] = useState<DraftDrawing>(EMPTY_DRAFT);
  const [shown, setShown] = useState<Comment | null>(null);
  const swipeStart = useRef<number | null>(null);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  const lastLikeAt = useRef(Number.NEGATIVE_INFINITY);
  const [burst, setBurst] = useState(0);

  const index = order.indexOf(photoId);
  const photo = album.photos.find((p) => p.id === photoId);
  const prevId = index > 0 ? order[index - 1] : undefined;
  const nextId = index >= 0 && index < order.length - 1 ? order[index + 1] : undefined;
  const meId = album.me?.id ?? null;
  const mine = meId !== null && (photo?.pickedBy.includes(meId) ?? false);
  const names = new Map(album.choosers.map((c) => [c.id, c.displayName]));
  const pickedByNames = (photo?.pickedBy ?? []).map((id) => (id === meId ? 'Bạn' : (names.get(id) ?? '?')));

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
  // Bấm nhanh nút chuyển ảnh / thanh so sánh không phải là thả tim.
  const onControl = (target: EventTarget) => target instanceof Element && target.closest('button, input') !== null;
  const detectDoubleTap = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch' || onControl(e.target)) return;
    const prev = lastTap.current;
    const at = e.timeStamp;
    if (prev && at - prev.at < DOUBLE_TAP_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < DOUBLE_TAP_PX) {
      lastTap.current = null;
      likeByGesture(at);
    } else {
      lastTap.current = { at, x: e.clientX, y: e.clientY };
    }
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
      role="dialog"
      aria-label={`Ảnh ${photo.fileName}`}
      className="fixed inset-0 z-40 flex animate-fade-in flex-col bg-neutral-950 text-white md:flex-row"
    >
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-2 px-3 py-3 text-sm">
          <button type="button" aria-label="Đóng" className="rounded-full bg-white/10 p-2 transition hover:bg-white/20" onClick={onClose}>
            <CloseIcon width={18} height={18} />
          </button>
          <span className="truncate font-medium text-white/90">{photo.fileName}</span>
          <span className="ml-auto shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs tabular-nums text-white/70">
            {index + 1}/{order.length}
          </span>
        </div>

        <div
          className="relative flex min-h-0 flex-1 touch-manipulation items-center justify-center px-2"
          onDoubleClick={(e) => {
            if (!onControl(e.target)) likeByGesture(e.timeStamp);
          }}
          onPointerDown={(e) => {
            // Đang kéo thanh so sánh trước/sau thì không coi là vuốt chuyển ảnh.
            if (!draft.active && !photo?.edited) swipeStart.current = e.clientX;
          }}
          onPointerUp={(e) => {
            const start = swipeStart.current;
            swipeStart.current = null;
            if (start === null || draft.active) return;
            const dx = e.clientX - start;
            if (dx > SWIPE_PX && prevId) onNavigate(prevId);
            else if (dx < -SWIPE_PX && nextId) onNavigate(nextId);
            else detectDoubleTap(e);
          }}
        >
          {photo.edited ? (
            <BeforeAfter
              before={photo.previewUrl}
              after={photo.edited.previewUrl}
              alt={photo.fileName}
              className="max-h-[calc(55dvh)] md:max-h-[calc(100dvh-8.5rem)]"
            />
          ) : (
          <div className="relative">
            <img
              src={photo.previewUrl}
              alt={photo.fileName}
              draggable={false}
              className="block max-h-[calc(55dvh)] max-w-full select-none rounded-lg object-contain md:max-h-[calc(100dvh-9rem)]"
            />
            {draft.active || draft.strokes.length > 0 ? (
              <DrawingLayer strokes={draft.strokes} {...(draft.active ? { onAddStroke: addStroke } : {})} />
            ) : (
              shown?.drawing && <DrawingLayer strokes={shown.drawing} />
            )}
          </div>
          )}
          {burst > 0 && (
            <HeartIcon
              key={burst}
              filled
              width={110}
              height={110}
              strokeWidth={0}
              className="pointer-events-none absolute left-1/2 top-1/2 -ml-[55px] -mt-[55px] animate-heart-burst text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.35)]"
            />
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

        <div className="flex items-center gap-3 px-4 py-3">
          <p className="min-w-0 flex-1 truncate text-sm text-white/60">
            {pickedByNames.length > 0 ? `${pickedByNames.join(', ')} đã chọn` : 'Chưa ai chọn ảnh này'}
          </p>
          {album.selectionOpen && (
            <button
              type="button"
              aria-pressed={mine}
              onClick={() => onTogglePick(photo.id)}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition active:scale-95 ${
                mine ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <HeartIcon filled={mine} width={20} height={20} className={mine ? 'animate-heart-pop' : ''} />{' '}
              {mine ? 'Đã chọn' : 'Chọn ảnh'}
              <kbd className="hidden rounded bg-white/15 px-1.5 text-[11px] font-normal sm:inline">Space</kbd>
            </button>
          )}
        </div>
      </div>

      <aside className="flex max-h-[38dvh] min-h-0 flex-col rounded-t-3xl bg-white text-neutral-900 md:max-h-none md:w-96 md:rounded-none">
        <CommentPanel
          token={token}
          album={album}
          photoId={photo.id}
          draft={draft}
          onDraftChange={setDraft}
          shownDrawingId={shown?.id ?? null}
          onShowDrawing={setShown}
          onNeedName={onNeedName}
        />
      </aside>
    </div>
  );
}

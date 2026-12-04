import { useEffect, useRef, useState } from 'react';
import { DRAWING_STROKES_MAX, type Comment, type PublicAlbum } from '@proofing/shared';
import { BeforeAfter } from '../ui/BeforeAfter';
import { useEscapeLayer } from '../ui/escape-stack';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../ui/icons';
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
      className="fixed inset-0 z-40 flex flex-col bg-neutral-950 text-white md:flex-row"
    >
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-2 px-3 py-2 text-sm">
          <button type="button" aria-label="Đóng" className="rounded-full p-2 hover:bg-white/10" onClick={onClose}>
            <CloseIcon />
          </button>
          <span className="truncate font-medium">{photo.fileName}</span>
          <span className="ml-auto shrink-0 text-white/60">
            {index + 1}/{order.length}
          </span>
        </div>

        <div
          className="relative flex min-h-0 flex-1 items-center justify-center px-2"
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
            if (dx < -SWIPE_PX && nextId) onNavigate(nextId);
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
              className="block max-h-[calc(55dvh)] max-w-full select-none object-contain md:max-h-[calc(100dvh-8.5rem)]"
            />
            {draft.active || draft.strokes.length > 0 ? (
              <DrawingLayer strokes={draft.strokes} {...(draft.active ? { onAddStroke: addStroke } : {})} />
            ) : (
              shown?.drawing && <DrawingLayer strokes={shown.drawing} />
            )}
          </div>
          )}
          {prevId && (
            <button
              type="button"
              aria-label="Ảnh trước"
              className="absolute left-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/40 p-2 hover:bg-black/60 sm:block"
              onClick={() => onNavigate(prevId)}
            >
              <ChevronLeftIcon />
            </button>
          )}
          {nextId && (
            <button
              type="button"
              aria-label="Ảnh sau"
              className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/40 p-2 hover:bg-black/60 sm:block"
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

        <div className="flex items-center gap-3 px-3 py-3">
          <p className="min-w-0 flex-1 truncate text-sm text-white/70">
            {pickedByNames.length > 0 ? `${pickedByNames.join(', ')} đã chọn` : 'Chưa ai chọn ảnh này'}
          </p>
          {album.selectionOpen && (
            <button
              type="button"
              aria-pressed={mine}
              onClick={() => onTogglePick(photo.id)}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold ${
                mine ? 'bg-rose-500 text-white' : 'bg-white text-neutral-900'
              }`}
            >
              <CheckIcon width={18} height={18} /> {mine ? 'Đã chọn' : 'Chọn ảnh'}
              <kbd className="hidden rounded bg-black/10 px-1 text-xs font-normal sm:inline">Space</kbd>
            </button>
          )}
        </div>
      </div>

      <aside className="flex max-h-[38dvh] min-h-0 flex-col bg-white text-neutral-900 md:max-h-none md:w-96">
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

import { useEffect, useRef, type RefObject } from 'react';
import type { CoverPosition } from '@trap-anh/shared';

interface CoverPositionEditorProps {
  image: RefObject<HTMLImageElement | null>;
  position: CoverPosition;
  saving: boolean;
  onChange: (position: CoverPosition) => void;
  onCancel: () => void;
}

const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value * 100) / 100));

function overflow(image: HTMLImageElement | null, frame: HTMLElement) {
  if (!image?.naturalWidth || !image.naturalHeight) return { x: 0, y: 0 };
  const { width, height } = frame.getBoundingClientRect();
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  return { x: scale * image.naturalWidth - width, y: scale * image.naturalHeight - height };
}

export function CoverPositionEditor({ image, position, saving, onChange, onCancel }: CoverPositionEditorProps) {
  const overlay = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; position: CoverPosition } | null>(null);

  useEffect(() => {
    overlay.current?.scrollIntoView?.({ block: 'center' });
    overlay.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={overlay}
      role="group"
      tabIndex={0}
      aria-label="Kéo để căn ảnh bìa"
      aria-busy={saving}
      className="absolute inset-0 z-10 touch-none cursor-grab select-none outline-2 -outline-offset-2 outline-transparent focus-visible:outline-white active:cursor-grabbing"
      onPointerDown={(event) => {
        if (saving || event.button !== 0 || drag.current) return;
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, position };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (saving || start?.id !== event.pointerId) return;
        const extra = overflow(image.current, event.currentTarget);
        // object-position dịch ảnh theo phần dư của ảnh sau khi phóng vừa khung.
        const next = {
          x: extra.x >= 1 ? clamp(start.position.x - (event.clientX - start.x) * 100 / extra.x) : start.position.x,
          y: extra.y >= 1 ? clamp(start.position.y - (event.clientY - start.y) * 100 / extra.y) : start.position.y,
        };
        drag.current = { ...start, x: event.clientX, y: event.clientY, position: next };
        onChange(next);
      }}
      onLostPointerCapture={(event) => {
        if (drag.current?.id === event.pointerId) drag.current = null;
      }}
      onKeyDown={(event) => {
        if (saving) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          onCancel();
          return;
        }
        const x = event.key === 'ArrowLeft' ? 5 : event.key === 'ArrowRight' ? -5 : 0;
        const y = event.key === 'ArrowUp' ? 5 : event.key === 'ArrowDown' ? -5 : 0;
        if (!x && !y) return;
        event.preventDefault();
        const extra = overflow(image.current, event.currentTarget);
        onChange({
          x: extra.x >= 1 ? clamp(position.x + x) : position.x,
          y: extra.y >= 1 ? clamp(position.y + y) : position.y,
        });
      }}
    />
  );
}

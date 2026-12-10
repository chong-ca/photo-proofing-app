import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useEscapeLayer } from './escape-stack';

interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Không cho đóng bằng Esc / bấm nền (vd đang gửi request). */
  locked?: boolean;
}

export function Dialog({ open, title, onClose, children, locked = false }: DialogProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEscapeLayer(open, () => {
    if (!locked) onClose();
  });

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('input, textarea, button:not([data-dialog-close])')?.focus();
    return () => previous?.focus();
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-neutral-950/40 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !locked) onClose();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[90dvh] w-full max-w-md animate-sheet-in overflow-y-auto rounded-t-panel bg-white p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-panel"
      >
        <div className="mx-auto -mt-2 mb-4 h-1 w-10 rounded-full bg-neutral-200 sm:hidden" aria-hidden="true" />
        <h2 id={titleId} className="mb-3 text-lg font-semibold tracking-tight text-neutral-900">
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}

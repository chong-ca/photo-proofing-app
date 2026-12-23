import { useLayoutEffect, useId, useRef, type ReactNode } from 'react';
import { useEscapeLayer } from './escape-stack';
import { CloseIcon } from './icons';
import { useVisualViewport } from './use-visual-viewport';
import { GuideSpotlight, spotlightPanelPosition } from './GuideSpotlight';

interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  showClose?: boolean;
  spotlight?: { rect: DOMRect | null; progress: string };
  /** Không cho đóng bằng Esc / bấm nền (vd đang gửi request). */
  locked?: boolean;
}

export function Dialog({ open, title, onClose, children, locked = false, wide = false, showClose = false, spotlight }: DialogProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const overlay = useVisualViewport<HTMLDivElement>(open && !spotlight, 'dialog');
  useEscapeLayer(open, () => {
    if (!locked) onClose();
  });

  useLayoutEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const initial = panel.current?.querySelector<HTMLElement>('[data-dialog-autofocus]')
      ?? panel.current?.querySelector<HTMLElement>('input, textarea, button:not([data-dialog-close])')
      ?? panel.current;
    initial?.focus();
    return () => previous?.focus();
  }, [open]);

  if (!open) return null;
  const rect = spotlight?.rect ?? null;
  const position = spotlightPanelPosition(rect);
  return (
    <div
      ref={overlay}
      className={`fixed z-50 flex items-end justify-center sm:items-center ${
        spotlight ? `inset-0 p-3 ${position ? '' : 'bg-black/50'}` : 'inset-x-0 top-(--dialog-top,0px) h-(--dialog-height,100dvh) animate-fade-in bg-[#0a0a0a]/40 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur-sm sm:p-4 sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))]'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !locked && !spotlight) onClose();
      }}
    >
      {rect && position && <GuideSpotlight rect={rect} />}
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-scrollable-dialog=""
        style={position}
        className={`w-full overflow-y-auto overscroll-contain bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl ${
          spotlight ? `${position ? 'absolute' : 'relative'} max-h-[90dvh] max-w-md rounded-2xl` : `max-h-[90%] animate-sheet-in rounded-t-panel sm:rounded-panel ${wide ? 'max-w-2xl max-sm:px-4' : 'max-w-md'}`
        }`}
        onKeyDown={(event) => {
          if (event.key !== 'Tab' || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
          const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]')]
            .filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
          const first = focusable[0];
          const last = focusable.at(-1);
          const active = document.activeElement;
          if (!first || !last) {
            event.preventDefault();
          } else if (event.shiftKey ? active === first || active === event.currentTarget : active === last) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
          }
        }}
      >
        {!spotlight && <div className="mx-auto -mt-2 mb-4 h-1 w-10 rounded-full bg-neutral-200 sm:hidden" aria-hidden="true" />}
        {spotlight && <p className="mb-2 text-sm font-semibold tabular-nums text-neutral-600">{spotlight.progress}</p>}
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight text-neutral-900">{title}</h2>
          {showClose && (
            <button type="button" data-dialog-close aria-label="Đóng" disabled={locked} onClick={onClose} className="grid size-10 shrink-0 place-items-center rounded-button text-neutral-700 hover:bg-neutral-100 disabled:opacity-50">
              <CloseIcon width={20} height={20} />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

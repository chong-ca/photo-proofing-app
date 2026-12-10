import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';

export function useResponsiveDialog(wideQuery?: string) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);

  function close() {
    if (dialogRef.current?.open) dialogRef.current.close();
  }

  useEffect(() => {
    if (!open || !wideQuery) return;
    const wideScreen = window.matchMedia(wideQuery);
    const closeOnWideScreen = () => {
      if (wideScreen.matches) close();
    };
    wideScreen.addEventListener('change', closeOnWideScreen);
    closeOnWideScreen();
    return () => wideScreen.removeEventListener('change', closeOnWideScreen);
  }, [open, wideQuery]);

  return {
    close,
    trigger: {
      ref: triggerRef,
      'aria-haspopup': 'dialog' as const,
      'aria-controls': id,
      'aria-expanded': open,
      onClick: () => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        triggerRef.current?.focus({ preventScroll: true });
        dialog.showModal();
        setOpen(true);
      },
    },
    dialog: {
      'data-responsive-dialog': '',
      id,
      ref: dialogRef,
      onClose: () => setOpen(dialogRef.current?.open ?? false),
      onClick: (event: MouseEvent<HTMLDialogElement>) => {
        if (event.target === event.currentTarget) close();
      },
    },
  };
}

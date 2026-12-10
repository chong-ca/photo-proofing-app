import type { ReactNode } from 'react';
import { Dialog } from './Dialog';
import { btn } from './button';
import { CloseIcon } from './icons';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  confirmIcon?: ReactNode;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, title, children, confirmLabel, confirmIcon, danger, busy = false, onConfirm, onCancel }: ConfirmDialogProps) {
  return (
    <Dialog open={open} title={title} onClose={onCancel} locked={busy}>
      {children && <div className="text-sm text-neutral-700">{children}</div>}
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className={btn.secondary} onClick={onCancel} disabled={busy}>
          {confirmIcon && <CloseIcon width={16} height={16} />} Huỷ
        </button>
        <button
          type="button"
          className={danger ? btn.danger : btn.primary}
          onClick={onConfirm}
          disabled={busy}
        >
          {confirmIcon} {busy ? 'Đang xử lý…' : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

import type { ReactNode } from 'react';
import { CloseIcon } from './icons';
import type { useResponsiveDialog } from './useResponsiveDialog';
import './side-menu.css';

interface SideMenuProps {
  menu: ReturnType<typeof useResponsiveDialog>;
  title: string;
  closeLabel: string;
  className: string;
  closeClassName: string;
  children: ReactNode;
}

export function SideMenu({ menu, title, closeLabel, className, closeClassName, children }: SideMenuProps) {
  const titleId = `${menu.dialog.id}-title`;
  return (
    <dialog {...menu.dialog} aria-labelledby={titleId} className={`side-menu ${className}`}>
      <div className="side-menu-body">
        <div className="flex items-center justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          <button type="button" className={closeClassName} aria-label={closeLabel} onClick={menu.close}>
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

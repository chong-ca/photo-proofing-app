import type { ReactNode, Ref } from 'react';
import { DEFAULT_COVER_POSITION, type CoverPosition } from '@trap-anh/shared';

interface CoverHeroProps {
  coverUrl: string | null;
  className?: string;
  ref?: Ref<HTMLDivElement> | undefined;
  imageRef?: Ref<HTMLImageElement> | undefined;
  position?: CoverPosition;
  editor?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

/** Studio và trang khách dùng cùng cách căn và cắt ảnh bìa. */
export function CoverHero({ coverUrl, className = '', ref, imageRef, position = DEFAULT_COVER_POSITION, editor, actions, children }: CoverHeroProps) {
  return (
    <div ref={ref} className={`relative h-64 w-full overflow-hidden rounded-photo bg-neutral-900 sm:h-80 ${className}`}>
      {coverUrl && (
        <img
          ref={imageRef}
          src={coverUrl}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
          style={{ objectPosition: `${position.x}% ${position.y}%` }}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/30" />
      <div className="absolute inset-x-0 bottom-0 mx-auto max-w-[1600px] px-5 pb-7 text-white sm:px-8 sm:pb-10">{children}</div>
      {editor}
      {actions && <div className="absolute right-3 top-3 z-20 sm:right-5 sm:top-5">{actions}</div>}
    </div>
  );
}

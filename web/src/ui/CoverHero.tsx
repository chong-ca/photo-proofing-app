import type { ReactNode, Ref } from 'react';

interface CoverHeroProps {
  coverUrl: string | null;
  /** Chiều cao khung, vì trang khách cần ảnh bìa cao hơn trang studio. */
  className: string;
  ref?: Ref<HTMLDivElement> | undefined;
  children: ReactNode;
}

/** Ảnh bìa tràn ngang, phủ gradient tối để chữ trắng đọc được; chưa có ảnh bìa thì nền tối. */
export function CoverHero({ coverUrl, className, ref, children }: CoverHeroProps) {
  return (
    <div ref={ref} className={`relative w-full overflow-hidden bg-neutral-900 ${className}`}>
      {coverUrl && <img src={coverUrl} alt="" className="h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/30" />
      <div className="absolute inset-x-0 bottom-0 mx-auto max-w-[1600px] px-5 pb-7 text-white sm:px-8 sm:pb-10">{children}</div>
    </div>
  );
}

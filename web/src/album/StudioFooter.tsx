import type { PublicAlbum } from '@trap-anh/shared';

/** Thông tin liên hệ studio ở cuối album; mục nào studio để trống thì không hiện. */
export function StudioFooter({ studio }: { studio: PublicAlbum['studio'] }) {
  const { phone, email, website, address } = studio;
  if (!phone && !email && !website && !address) return null;
  // Hiện gọn "studio.vn" thay vì cả "https://studio.vn/".
  const websiteLabel = website?.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const link = 'text-neutral-700 underline decoration-neutral-300 underline-offset-4 transition hover:text-neutral-900 hover:decoration-primary';
  return (
    <footer className="mx-auto mt-16 max-w-[1600px] border-t border-neutral-100 px-5 py-10 sm:px-8">
      <div className="flex flex-col items-center gap-3 text-center text-sm text-neutral-500">
        {studio.logoUrl && <img src={studio.logoUrl} alt="" className="h-12 w-12 rounded-full bg-white object-contain ring-1 ring-neutral-900/10" />}
        <p className="font-semibold text-neutral-900">{studio.name}</p>
        <ul aria-label="Liên hệ studio" className="flex flex-wrap justify-center gap-x-5 gap-y-1.5">
          {phone && (
            <li>
              <a className={link} href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
                {phone}
              </a>
            </li>
          )}
          {email && (
            <li>
              <a className={link} href={`mailto:${email}`}>
                {email}
              </a>
            </li>
          )}
          {website && (
            <li>
              <a className={link} href={website} target="_blank" rel="noopener noreferrer">
                {websiteLabel}
              </a>
            </li>
          )}
        </ul>
        {address && <p>{address}</p>}
      </div>
    </footer>
  );
}

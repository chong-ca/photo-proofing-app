import type { PublicAlbum } from '@trap-anh/shared';
import { GlobeIcon, MailIcon, MapPinIcon, PhoneIcon } from '../ui/icons';

/** Thông tin liên hệ studio ở cuối album; mục nào studio để trống thì không hiện. */
export function StudioFooter({ studio }: { studio: PublicAlbum['studio'] }) {
  const { phone, email, website, address } = studio;
  const hasContactLinks = [phone, email, website].some(Boolean);
  if (!hasContactLinks && !address) return null;
  // Hiện gọn "studio.vn" thay vì cả "https://studio.vn/".
  const websiteLabel = website?.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const label = 'inline-flex min-w-0 max-w-full items-start gap-1.5';
  const link = `${label} group rounded-sm text-neutral-700 transition hover:text-primary`;
  const linkText = 'min-w-0 underline decoration-neutral-300 underline-offset-4 group-hover:decoration-primary';
  const contactItem = 'flex min-w-0 max-w-full items-start gap-2.5 before:hidden sm:before:block sm:before:mt-2 sm:before:size-1 sm:before:shrink-0 sm:before:rounded-full sm:before:bg-neutral-400 sm:first:before:hidden';
  const icon = 'mt-0.5 size-4 shrink-0 text-neutral-500';
  return (
    <footer className="mx-auto mt-6 max-w-xl px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center text-sm [overflow-wrap:anywhere]">
      <div className="flex items-center justify-center gap-3 before:h-px before:min-w-3 before:flex-1 before:bg-neutral-200 after:h-px after:min-w-3 after:flex-1 after:bg-neutral-200 sm:gap-5">
        <div className="flex min-w-0 items-center gap-2.5">
          {studio.logoUrl && <img src={studio.logoUrl} alt="" className="size-8 shrink-0 rounded-full bg-white object-contain ring-1 ring-neutral-900/10" />}
          <p className="font-semibold tracking-tight text-neutral-900">{studio.name}</p>
        </div>
      </div>
      {hasContactLinks && (
        <ul aria-label="Liên hệ studio" className="mt-2.5 flex flex-col items-center gap-y-1.5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-center sm:gap-x-2.5">
          {phone && (
            <li className={contactItem}>
              <a className={link} href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
                <PhoneIcon className={icon} />
                <span className={linkText}>{phone}</span>
              </a>
            </li>
          )}
          {email && (
            <li className={contactItem}>
              <a className={link} href={`mailto:${email}`}>
                <MailIcon className={icon} />
                <span className={linkText}>{email}</span>
              </a>
            </li>
          )}
          {website && (
            <li className={contactItem}>
              <a className={link} href={website} target="_blank" rel="noopener noreferrer">
                <GlobeIcon className={icon} />
                <span className={linkText}>{websiteLabel}</span>
              </a>
            </li>
          )}
        </ul>
      )}
      {address && (
        <p className={`${label} mt-1.5 text-neutral-600`}>
          <MapPinIcon className={icon} />
          <span className="min-w-0">{address}</span>
        </p>
      )}
    </footer>
  );
}

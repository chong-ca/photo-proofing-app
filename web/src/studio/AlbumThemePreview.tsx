import { useId, type CSSProperties } from 'react';
import { onPrimaryColor } from '../ui/brand';
import { CoverHero } from '../ui/CoverHero';
import { BellIcon, ChatIcon, CheckIcon, ChevronDownIcon, DownloadIcon, EyeIcon, GridIcon, HeartIcon, ImageIcon, MoonIcon, ShareIcon, SortIcon, UserIcon } from '../ui/icons';

const filters = [
  { label: 'Tất cả', icon: GridIcon, count: 8 },
  { label: 'Đã chọn', icon: HeartIcon, count: 3, filled: true },
  { label: 'Tôi chọn', icon: UserIcon, count: 2 },
  { label: 'Chưa chọn', icon: HeartIcon, count: 5 },
  { label: 'Có góp ý', icon: ChatIcon, count: 2 },
  { label: 'Ảnh in', icon: ImageIcon, count: 1 },
];

const photos = [
  { file: 'procession', pickedByOther: true, comments: 2 },
  { file: 'wedding-party', picked: true, print: 'Ảnh để bàn' },
  { file: 'tea-ceremony' },
  { file: 'flower-arch' },
  { file: 'portrait', picked: true },
  { file: 'banquet', comments: 1 },
  { file: 'floral-tray' },
  { file: 'family' },
];

const imageRoot = '/album-preview';
const toolbarItem = 'inline-flex h-6 items-center gap-1 rounded-md bg-white/20 px-1.5 font-medium text-white backdrop-blur-md';
const filterItem = 'inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-medium';
const accent = 'bg-primary-fill text-on-primary-fill';

export function AlbumThemePreview({ color, studioName, logoUrl }: { color: string; studioName: string; logoUrl: string | null }) {
  const titleId = useId();
  const palette = { '--color-primary-fill': color, '--color-on-primary-fill': onPrimaryColor(color) } as CSSProperties;

  return (
    <figure aria-labelledby={titleId} className="@container mt-4 overflow-hidden rounded-xl border border-neutral-200 bg-surface" style={palette}>
      <figcaption id={titleId} className="flex items-center gap-2 border-b border-neutral-200 px-3 py-2.5 text-sm font-medium text-neutral-700">
        <EyeIcon width={16} height={16} /> Xem trước album khách
      </figcaption>
      <div aria-hidden="true" className="space-y-1.5 p-1.5 text-[10px] leading-tight @min-[420px]:space-y-2 @min-[420px]:p-2">
        <CoverHero
          coverUrl={`${imageRoot}/cover.jpg`}
          position={{ x: 50, y: 20 }}
          heightClassName="h-32 @min-[420px]:h-40 @min-[560px]:h-44"
          contentClassName="px-3 pb-3 @min-[420px]:px-4 @min-[420px]:pb-4"
          actions={(
            <div className="flex gap-1">
              <span className={toolbarItem}><BellIcon width={12} height={12} /></span>
              <span className={toolbarItem}><MoonIcon width={12} height={12} /></span>
              <span className={toolbarItem}><ShareIcon width={12} height={12} /><span className="hidden @min-[420px]:inline">Chia sẻ</span></span>
              <span className={toolbarItem}><DownloadIcon width={12} height={12} /><span className="hidden @min-[420px]:inline">Tải ảnh</span></span>
              <span className={`inline-flex h-6 items-center gap-1 rounded-md px-2 font-semibold ${accent}`}><CheckIcon width={12} height={12} /> Chốt</span>
            </div>
          )}
        >
          <p className="flex items-center gap-1.5 font-semibold uppercase tracking-[0.14em] text-white/80">
            {logoUrl && <img src={logoUrl} alt="" className="size-5 shrink-0 rounded-full bg-white object-contain ring-1 ring-white/40" />}
            <span className="truncate">{studioName.trim() || 'Studio'}</span>
          </p>
          <p className="mt-1 text-xl font-semibold tracking-tight @min-[420px]:text-2xl">Cưới Miền Tây</p>
          <p className="mt-1 text-white/80">8 ảnh · Bạn là <span className="font-semibold text-white">Khách</span></p>
        </CoverHero>

        <p className="rounded-photo bg-sky-50 px-2 py-2 text-center text-sky-900">Còn 7 ngày để chọn ảnh</p>

        <div className="flex flex-wrap items-center gap-1">
          {filters.map(({ label, icon: Icon, count, filled }, index) => (
            <span key={label} className={`${filterItem} ${index === 0 ? accent : 'bg-neutral-100 text-neutral-600'}`}>
              <Icon width={11} height={11} {...(filled && { filled, className: 'text-rose-500' })} />
              {label} <span className="opacity-65">{count}</span>
            </span>
          ))}
          <span className={`ml-auto ${filterItem} bg-neutral-100 text-neutral-600`}>
            <SortIcon width={11} height={11} /> Cũ nhất <ChevronDownIcon width={10} height={10} />
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 @min-[420px]:grid-cols-4 @min-[420px]:gap-2">
          {photos.map(({ file, picked, pickedByOther, comments, print }, index) => (
            <div key={file} className={`relative aspect-[3/2] overflow-hidden rounded-photo bg-neutral-100 ${index >= 4 ? 'hidden @min-[420px]:block' : ''}`}>
              <img src={`${imageRoot}/${file}.jpg`} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
              <div className="absolute inset-0 bg-linear-to-t from-black/45 via-transparent to-transparent" />
              {print && <span className="absolute left-1 top-1 rounded-sm bg-sky-100 px-1 py-0.5 font-medium text-sky-950">{print}</span>}
              <div className="absolute bottom-1 left-1 flex gap-1">
                {pickedByOther && <span className="inline-flex items-center gap-1 rounded-sm bg-black/45 px-1 py-0.5 text-white"><HeartIcon filled width={10} height={10} className="text-rose-400" /> Mẹ</span>}
                {comments && <span className="inline-flex items-center gap-1 rounded-sm bg-black/45 px-1 py-0.5 text-white"><ChatIcon width={10} height={10} /> {comments}</span>}
              </div>
              <HeartIcon filled={Boolean(picked)} width={17} height={17} className={`absolute bottom-1 right-1 drop-shadow ${picked ? 'text-rose-500' : 'text-white'}`} />
            </div>
          ))}
        </div>

        <div className="ml-auto flex w-fit items-center gap-1.5 rounded-panel bg-surface p-1 shadow-sm ring-1 ring-neutral-200">
          <span className="grid size-5 place-items-center rounded-full border-2 border-emerald-500 text-rose-500"><HeartIcon filled width={11} height={11} /></span>
          <span className="font-semibold text-neutral-900">3<span className="font-normal text-neutral-500">/3</span></span>
          <span className={`rounded-md px-2.5 py-1.5 font-semibold ${accent}`}>Chốt</span>
        </div>
      </div>
    </figure>
  );
}

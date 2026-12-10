import { useEffect, useId, useRef, useState } from 'react';
import type { PublicAlbum } from '@trap-anh/shared';
import { publicApi } from '../api/public';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { CoverHero } from '../ui/CoverHero';
import { CheckIcon, DownloadIcon, LinkIcon, ShareIcon } from '../ui/icons';
import { useToast } from '../ui/toast';

// Thanh trên cùng nằm đè lên ảnh bìa (nút trong suốt), cuộn qua ảnh bìa thì thành nền trắng.
const barBtn = (solid: boolean) =>
  `inline-flex h-9 items-center gap-1.5 rounded-button px-2.5 text-sm font-medium backdrop-blur-md transition sm:px-3.5 ${
    solid ? 'bg-neutral-100 text-neutral-800 hover:bg-neutral-200' : 'bg-white/15 text-white hover:bg-white/25'
  }`;

interface AlbumHeaderProps {
  token: string;
  album: PublicAlbum;
  onRename: () => void;
  onSubmit: () => void;
  /** Số ảnh vượt gói: còn vượt thì chưa cho chốt. */
  overQuota: number;
}

export function AlbumHeader({ token, album, onRename, onSubmit, overQuota }: AlbumHeaderProps) {
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareViewOnly, setShareViewOnly] = useState(false);
  const [solid, setSolid] = useState(false);
  const shareOptionId = useId();
  const heroRef = useRef<HTMLDivElement>(null);
  const toast = useToast();

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || typeof IntersectionObserver === 'undefined') return;
    // Trừ đúng chiều cao thanh trên cùng: ảnh bìa vừa khuất sau thanh là đổi nền.
    const observer = new IntersectionObserver(([entry]) => setSolid(entry ? !entry.isIntersecting : false), {
      rootMargin: '-56px 0px 0px 0px',
    });
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  const isViewOnly = album.closedReason === 'view-only';
  const viewOnlyToken = isViewOnly ? undefined : album.viewOnlyToken;
  const shareToken = shareViewOnly ? (viewOnlyToken ?? token) : token;
  const shareUrl = `${location.origin}/a/${encodeURIComponent(shareToken)}`;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setSharing(false);
      toast('Đã sao chép link album.');
    } catch {
      toast('Hãy sao chép thủ công trong ô link chia sẻ.', 'error');
    }
  };
  const share = async () => {
    try {
      await navigator.share({
        title: album.title,
        text: isViewOnly || shareViewOnly ? 'Cùng xem ảnh với mình nhé' : 'Cùng chọn ảnh với mình nhé',
        url: shareUrl,
      });
      setSharing(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast('Hãy dùng nút Sao chép link để chia sẻ album.', 'error');
    }
  };

  return (
    <header className="px-4">
      <div
        className={`fixed inset-x-0 top-0 z-30 h-14 transition-colors duration-200 ${
          solid ? 'bg-white/90 shadow-[0_1px_0_rgba(0,0,0,0.06)] backdrop-blur-xl' : 'bg-transparent'
        }`}
      >
        <div className="mx-auto flex h-full max-w-7xl items-center gap-2 px-7 sm:px-9">
          <p
            aria-hidden={!solid}
            className={`min-w-0 flex-1 truncate text-sm font-semibold text-neutral-900 transition-opacity ${solid ? 'opacity-100' : 'opacity-0'}`}
          >
            {album.title}
          </p>
          <button type="button" aria-label="Chia sẻ" className={barBtn(solid)} onClick={() => {
            setShareViewOnly(false);
            setSharing(true);
          }}>
            <ShareIcon width={16} height={16} /> <span className="hidden sm:inline">Chia sẻ</span>
          </button>
          {album.allowDownload && (
            <button type="button" aria-label="Tải ảnh" className={barBtn(solid)} onClick={() => setDownloading(true)}>
              <DownloadIcon width={16} height={16} /> <span className="hidden sm:inline">Tải ảnh</span>
            </button>
          )}
          {album.selectionOpen && album.pickedCount > 0 && (
            <button
              type="button"
              aria-label="Chốt danh sách"
              onClick={onSubmit}
              disabled={overQuota > 0}
              title={overQuota > 0 ? `Vượt gói ${overQuota} ảnh. Bỏ bớt để chốt.` : 'Chốt danh sách ảnh gửi studio'}
              className="inline-flex h-9 items-center gap-1.5 rounded-button bg-rose-500 px-3.5 text-sm font-semibold text-white shadow-sm shadow-rose-500/30 transition hover:bg-rose-600 disabled:cursor-not-allowed disabled:bg-neutral-300 disabled:text-neutral-500 disabled:shadow-none"
            >
              <CheckIcon width={16} height={16} strokeWidth={2.5} /> Chốt
            </button>
          )}
        </div>
      </div>

      <CoverHero ref={heroRef} coverUrl={album.coverUrl} position={album.coverPosition}>
        <p className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.2em] text-white/70">
          {album.studio.logoUrl && (
            <img src={album.studio.logoUrl} alt="" className="h-8 w-8 rounded-full bg-white object-contain ring-2 ring-white/40" />
          )}
          {album.studio.name}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">{album.title}</h1>
        <p className="mt-3 text-sm text-white/80">
          {album.photos.length} ảnh
          {album.me && (
            <>
              {' · '}Bạn là <span className="font-semibold text-white">{album.me.displayName}</span>{' '}
              <button type="button" className="underline decoration-white/40 underline-offset-4 hover:decoration-white" onClick={onRename}>
                Đổi tên
              </button>
            </>
          )}
        </p>
      </CoverHero>

      <Dialog open={sharing} title="Chia sẻ album" onClose={() => setSharing(false)}>
        {viewOnlyToken && (
          <label className="flex items-start gap-2.5 rounded-panel bg-neutral-50 p-3 text-sm text-neutral-900">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-neutral-900"
              checked={shareViewOnly}
              onChange={(e) => setShareViewOnly(e.target.checked)}
              aria-labelledby={shareOptionId}
              aria-describedby={`${shareOptionId}-description`}
            />
            <span>
              <span id={shareOptionId} className="block font-medium">Chỉ xem ảnh</span>
              <span id={`${shareOptionId}-description`} className="block text-neutral-600">Bạn bè có thể xem ảnh mà không thả tim được.</span>
            </span>
          </label>
        )}
        <label className={`${viewOnlyToken ? 'mt-4 ' : ''}block text-sm font-medium text-neutral-900`}>
          Link chia sẻ
          <input
            className="mt-1 w-full rounded-button border border-neutral-300 px-3 py-2 text-sm font-normal"
            type="url"
            readOnly
            value={shareUrl}
            onFocus={(e) => e.target.select()}
          />
        </label>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className={btn.primary} onClick={() => void copyLink()}>
            <LinkIcon width={16} height={16} /> Sao chép link
          </button>
          {typeof navigator.share === 'function' && (
            <button type="button" className={btn.secondary} onClick={() => void share()}>
              <ShareIcon width={16} height={16} /> Gửi qua ứng dụng
            </button>
          )}
        </div>
      </Dialog>

      <Dialog open={downloading} title="Tải ảnh về máy" onClose={() => setDownloading(false)}>
        <ul className="flex flex-col gap-2">
          {album.photos.some((p) => p.edited) && (
            <DownloadOption
              href={publicApi.downloadUrl(token, 'all', 'edited')}
              title="Ảnh đã chỉnh sửa"
              detail="Bản studio đã sửa xong, chất lượng gốc"
            />
          )}
          <DownloadOption href={publicApi.downloadUrl(token, 'all', 'web')} title="Tất cả ảnh · bản xem" detail="Nhẹ, hợp để xem trên điện thoại" />
          <DownloadOption href={publicApi.downloadUrl(token, 'all', 'original')} title="Tất cả ảnh · bản gốc" detail="Dung lượng lớn, nên tải bằng Wi-Fi" />
          {album.pickedCount > 0 && (
            <>
              <DownloadOption href={publicApi.downloadUrl(token, 'picked', 'web')} title={`Ảnh đã chọn (${album.pickedCount}) · bản xem`} />
              <DownloadOption href={publicApi.downloadUrl(token, 'picked', 'original')} title={`Ảnh đã chọn (${album.pickedCount}) · bản gốc`} />
            </>
          )}
        </ul>
        <button type="button" className={`${btn.secondary} mt-4 w-full`} onClick={() => setDownloading(false)}>
          Đóng
        </button>
      </Dialog>
    </header>
  );
}

function DownloadOption({ href, title, detail }: { href: string; title: string; detail?: string }) {
  return (
    <li>
      <a href={href} download className="flex items-center gap-3 rounded-panel bg-neutral-50 px-4 py-3 transition hover:bg-neutral-100">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-button bg-white shadow-sm">
          <DownloadIcon width={16} height={16} className="text-neutral-700" />
        </span>
        <span className="flex flex-col">
          <span className="text-sm font-medium text-neutral-900">{title}</span>
          {detail && <span className="text-xs text-neutral-500">{detail}</span>}
        </span>
      </a>
    </li>
  );
}

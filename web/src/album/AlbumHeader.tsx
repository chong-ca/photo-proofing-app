import { useEffect, useId, useRef, useState } from 'react';
import type { PublicAlbum } from '@trap-anh/shared';
import { Dialog } from '../ui/Dialog';
import { btn, primaryButtonColors } from '../ui/button';
import { CoverHero } from '../ui/CoverHero';
import { BellIcon, CheckIcon, DownloadIcon, HelpIcon, LinkIcon, ShareIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { ThemeToggle } from '../ui/Theme';
import { hasPrintPicks } from './album-cache';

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
  onRemindDownload?: (() => void) | undefined;
  onDownload: () => void;
  onGuide?: (() => void) | undefined;
  /** Số ảnh vượt gói: còn vượt thì chưa cho chốt. */
  overQuota: number;
}

export function AlbumHeader({ token, album, onRename, onSubmit, onRemindDownload, onDownload, onGuide, overQuota }: AlbumHeaderProps) {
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
          solid ? 'bg-surface/90 shadow-[0_1px_0_rgba(0,0,0,0.06)] backdrop-blur-xl' : 'bg-transparent'
        }`}
      >
        <div className="mx-auto flex h-full max-w-7xl items-center gap-1 px-4 sm:gap-2 sm:px-9">
          <p
            aria-hidden={!solid}
            className={`min-w-0 flex-1 truncate text-sm font-semibold text-neutral-900 transition-opacity ${solid ? 'opacity-100' : 'opacity-0'}`}
          >
            {album.title}
          </p>
          {onGuide && <button
            type="button"
            className={barBtn(solid)}
            aria-label="Hướng dẫn"
            aria-haspopup="dialog"
            title="Hướng dẫn"
            data-album-guide-trigger=""
            onClick={onGuide}
          >
            <HelpIcon width={16} height={16} /> <span className="hidden sm:inline">Hướng dẫn</span>
          </button>}
          {album.allowDownload && onRemindDownload && (
            <button
              type="button"
              className={barBtn(solid)}
              aria-label="Xem lại nhắc nhở tải ảnh"
              title="Xem lại nhắc nhở tải ảnh"
              onClick={onRemindDownload}
            >
              <BellIcon width={16} height={16} />
            </button>
          )}
          <ThemeToggle className={barBtn(solid)} iconSize={16} />
          <button type="button" aria-label="Chia sẻ" data-album-guide="share" className={barBtn(solid)} onClick={() => {
            setShareViewOnly(false);
            setSharing(true);
          }}>
            <ShareIcon width={16} height={16} /> <span className="hidden sm:inline">Chia sẻ</span>
          </button>
          {album.allowDownload && (
            <button type="button" aria-label="Tải ảnh" data-album-guide="download" className={barBtn(solid)} onClick={onDownload}>
              <DownloadIcon width={16} height={16} /> <span className="hidden sm:inline">Tải ảnh</span>
            </button>
          )}
          {album.selectionOpen && (album.pickedCount > 0 || hasPrintPicks(album)) && (
            <button
              type="button"
              aria-label="Chốt danh sách"
              onClick={onSubmit}
              disabled={overQuota > 0}
              title={overQuota > 0 ? `Vượt gói ${overQuota} ảnh. Bỏ bớt để chốt.` : 'Chốt danh sách ảnh gửi studio'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-button px-3.5 text-sm font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:bg-neutral-300 disabled:text-neutral-500 disabled:shadow-none ${primaryButtonColors}`}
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
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary-fill"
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
    </header>
  );
}

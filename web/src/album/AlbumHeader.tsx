import { useState } from 'react';
import type { PublicAlbum } from '@proofing/shared';
import { publicApi } from '../api/public';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { DownloadIcon, ShareIcon } from '../ui/icons';
import { useToast } from '../ui/toast';

const heroBtn =
  'inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-2 text-sm font-medium text-white backdrop-blur-md transition hover:bg-white/25';

export function AlbumHeader({ token, album, onRename }: { token: string; album: PublicAlbum; onRename: () => void }) {
  const [downloading, setDownloading] = useState(false);
  const toast = useToast();

  const share = async () => {
    // Link chia sẻ là link album, không kèm ảnh đang mở.
    const url = `${location.origin}/a/${token}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: album.title, text: 'Cùng chọn ảnh với mình nhé', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast('Đã copy link album. Gửi cho người nhà để cùng chọn.');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast('Không chia sẻ được. Hãy copy link trên thanh địa chỉ.', 'error');
    }
  };

  return (
    <header>
      <div className="relative h-[52svh] min-h-72 w-full overflow-hidden bg-neutral-900 sm:h-[60svh]">
        {album.coverUrl && <img src={album.coverUrl} alt="" className="h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/20" />
        <div className="absolute right-3 top-3 flex gap-2 sm:right-6 sm:top-5">
          <button type="button" className={heroBtn} onClick={() => void share()}>
            <ShareIcon width={16} height={16} /> Chia sẻ
          </button>
          {album.allowDownload && (
            <button type="button" className={heroBtn} onClick={() => setDownloading(true)}>
              <DownloadIcon width={16} height={16} /> Tải ảnh
            </button>
          )}
        </div>
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-[1600px] px-5 pb-7 text-white sm:px-8 sm:pb-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/70">{album.studio.name}</p>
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
        </div>
      </div>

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
      <a href={href} download className="flex items-center gap-3 rounded-2xl bg-neutral-50 px-4 py-3 transition hover:bg-neutral-100">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white shadow-sm">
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

import { useState } from 'react';
import type { PublicAlbum } from '@proofing/shared';
import { publicApi } from '../api/public';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { DownloadIcon, ShareIcon } from '../ui/icons';
import { useToast } from '../ui/toast';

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
      <div className="relative h-44 w-full overflow-hidden bg-neutral-800 sm:h-64">
        {album.coverUrl && <img src={album.coverUrl} alt="" className="h-full w-full object-cover opacity-80" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-4 pb-4 text-white">
          <p className="text-xs font-medium uppercase tracking-wider text-white/80">{album.studio.name}</p>
          <h1 className="text-2xl font-semibold sm:text-3xl">{album.title}</h1>
        </div>
      </div>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <p className="text-sm text-neutral-600">
          {album.me ? (
            <>
              Bạn là <span className="font-semibold text-neutral-900">{album.me.displayName}</span>{' '}
              <button type="button" className="text-rose-600 underline-offset-2 hover:underline" onClick={onRename}>
                Đổi tên
              </button>
            </>
          ) : (
            `${album.photos.length} ảnh`
          )}
        </p>
        <div className="flex gap-1">
          <button type="button" className={btn.ghost} onClick={() => void share()}>
            <ShareIcon /> Chia sẻ
          </button>
          {album.allowDownload && (
            <button type="button" className={btn.ghost} onClick={() => setDownloading(true)}>
              <DownloadIcon /> Tải ảnh
            </button>
          )}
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
      <a href={href} download className="flex items-center gap-3 rounded-lg border border-neutral-200 px-3 py-2.5 hover:bg-neutral-50">
        <DownloadIcon className="shrink-0 text-neutral-500" />
        <span className="flex flex-col">
          <span className="text-sm font-medium text-neutral-900">{title}</span>
          {detail && <span className="text-xs text-neutral-500">{detail}</span>}
        </span>
      </a>
    </li>
  );
}

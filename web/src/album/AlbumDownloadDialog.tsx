import type { PublicAlbum } from '@trap-anh/shared';
import { publicApi } from '../api/public';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { DownloadIcon } from '../ui/icons';

export function AlbumDownloadDialog({ token, album, open, onClose }: {
  token: string;
  album: PublicAlbum;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} title="Tải ảnh về máy" onClose={onClose}>
      <ul className="flex flex-col gap-2">
        {album.photos.some((p) => p.edited) && (
          <DownloadOption
            href={publicApi.downloadUrl(token, 'all', 'edited')}
            title="Ảnh đã chỉnh sửa"
            detail="Bản studio đã sửa xong, cạnh dài tối đa 3000px"
          />
        )}
        <DownloadOption href={publicApi.downloadUrl(token, 'all', 'web')} title="Tất cả ảnh · bản xem" detail="Nhẹ, hợp để xem trên điện thoại" />
        <DownloadOption href={publicApi.downloadUrl(token, 'all', 'original')} title="Tất cả ảnh · bản lớn" detail="Cạnh dài tối đa 3000px, không phải file gốc. Nên tải bằng Wi-Fi" />
        {album.pickedCount > 0 && (
          <>
            <DownloadOption href={publicApi.downloadUrl(token, 'picked', 'web')} title={`Ảnh đã chọn (${album.pickedCount}) · bản xem`} />
            <DownloadOption href={publicApi.downloadUrl(token, 'picked', 'original')} title={`Ảnh đã chọn (${album.pickedCount}) · bản lớn`} />
          </>
        )}
      </ul>
      <button type="button" className={`${btn.secondary} mt-4 w-full`} onClick={onClose}>
        Đóng
      </button>
    </Dialog>
  );
}

function DownloadOption({ href, title, detail }: { href: string; title: string; detail?: string }) {
  return (
    <li>
      <a href={href} download className="flex items-center gap-3 rounded-panel bg-neutral-50 px-4 py-3 transition hover:bg-neutral-100">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-button bg-surface shadow-sm">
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

import { useState } from 'react';
import { CopyIcon, DownloadIcon } from '../ui/icons';
import type { AlbumDetail, Comment } from '@trap-anh/shared';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { useToast } from '../ui/toast';
import { printOptions } from '../album/print-photos';
import { buildExportRows, downloadText, lightroomFilter, plainList, toCsv, type ExportScope } from './export';

const EXPORT_SUFFIX: Record<ExportScope, string> = { picked: '', all: '', gate: '-anh-cong', table: '-anh-de-ban' };

interface ExportDialogProps {
  open: boolean;
  album: AlbumDetail;
  comments: Comment[];
  onClose: () => void;
}

export function ExportDialog({ open, album, comments, onClose }: ExportDialogProps) {
  const toast = useToast();
  const [withExtension, setWithExtension] = useState(false);
  const [scope, setScope] = useState<ExportScope>('picked');
  const rows = buildExportRows(album, comments, scope);
  const filter = lightroomFilter(rows, withExtension);
  const base = album.code.replace(/[^\p{L}\p{N}_-]+/gu, '-') + EXPORT_SUFFIX[scope];
  const scopes: { value: ExportScope; label: string; count: number }[] = [
    { value: 'picked', label: 'Ảnh khách đã chọn', count: album.pickedCount },
    { value: 'all', label: 'Tất cả', count: album.photoCount },
    ...printOptions.map(({ kind, label, flag }) => ({
      value: kind, label, count: album.photos.filter((photo) => photo[flag]).length,
    })),
  ];

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`Đã copy ${what}`);
    } catch {
      toast('Trình duyệt chặn copy. Hãy bôi đen và copy thủ công.', 'error');
    }
  };

  return (
    <Dialog open={open} title="Xuất danh sách ảnh" onClose={onClose}>
      <div className="flex flex-col gap-3 text-sm">
        <fieldset className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <legend className="sr-only">Danh sách cần xuất</legend>
          {scopes.map(({ value, label, count }) => (
            <label key={value} className="flex items-center gap-2">
              <input className="size-4 accent-neutral-900" type="radio" name="export-scope" value={value} checked={scope === value} onChange={() => setScope(value)} />
              {label} ({count})
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2">
          <input className="size-4 accent-neutral-900" type="checkbox" checked={withExtension} onChange={(e) => setWithExtension(e.target.checked)} />
          Kèm đuôi file
        </label>

        <div>
          <p className="mb-1 font-medium text-neutral-800">Chuỗi lọc cho Lightroom / Capture One</p>
          <textarea
            readOnly
            aria-label="Chuỗi lọc Lightroom"
            className="h-24 w-full rounded-field border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs outline-none focus:border-neutral-900"
            value={filter}
            onFocus={(e) => e.currentTarget.select()}
          />
          <p className="mt-1 text-xs text-neutral-500">
            Lightroom: Library Filter → Text → “Filename” “Contains”, dán chuỗi này vào. Capture One: ô tìm kiếm của Filters.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn.primary} disabled={rows.length === 0} onClick={() => void copy(filter, 'chuỗi lọc')}>
            <CopyIcon width={16} height={16} /> Copy chuỗi lọc
          </button>
          <button
            type="button"
            className={btn.secondary}
            disabled={rows.length === 0}
            onClick={() => downloadText(`${base}.txt`, plainList(rows, withExtension) + '\n', 'text/plain;charset=utf-8')}
          >
            <DownloadIcon width={16} height={16} /> Tải .txt (mỗi dòng 1 file)
          </button>
          <button
            type="button"
            className={btn.secondary}
            disabled={rows.length === 0}
            onClick={() => downloadText(`${base}.csv`, toCsv(rows), 'text/csv;charset=utf-8')}
          >
            <DownloadIcon width={16} height={16} /> Tải CSV chi tiết
          </button>
        </div>
        {rows.length === 0 && <p className="text-neutral-500">Chưa có ảnh nào để xuất.</p>}
      </div>
    </Dialog>
  );
}

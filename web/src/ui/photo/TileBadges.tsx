import type { PrintMark } from '@trap-anh/shared';
import { ChatIcon, HeartIcon } from '../icons';

/** Nhãn trên ô ảnh trong lưới, dùng chung cho trang khách và trang studio. */

export function EditedBadge({ inline = false }: { inline?: boolean }) {
  return (
    <span className={`pointer-events-none rounded-sm bg-surface/90 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 shadow-sm backdrop-blur ${inline ? '' : 'absolute left-2.5 top-2.5'}`}>
      Đã sửa
    </span>
  );
}

export function PrintBadge({ kind, label, id }: { kind: PrintMark['kind']; label: string; id?: string }) {
  const tone = kind === 'gate' ? 'bg-amber-100 text-amber-950' : 'bg-sky-100 text-sky-950';
  return <span id={id} className={`w-fit whitespace-nowrap rounded-sm px-1.5 py-0.5 text-[11px] font-semibold shadow-sm ${tone}`}>{label}</span>;
}

interface TileFooterProps {
  /** Tên những người đã thả tim (trang khách: trừ chính mình, vì đã có nút tim riêng). */
  pickedBy: string[];
  commentCount: number;
  /** Chừa chỗ bên phải cho nút tim của trang khách. */
  reserveRight?: boolean;
}

export function TileFooter({ pickedBy, commentCount, reserveRight = false }: TileFooterProps) {
  if (pickedBy.length === 0 && commentCount === 0) return null;
  return (
    <div
      className={`pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-center gap-1.5 text-[11px] font-medium text-white ${
        reserveRight ? 'pr-10' : ''
      }`}
    >
      {pickedBy.length > 0 && (
        <span title={`${pickedBy.join(', ')} đã chọn`} className="flex min-w-0 items-center gap-1 rounded-sm bg-black/40 px-2 py-0.5 backdrop-blur">
          <HeartIcon filled width={10} height={10} className="shrink-0 text-rose-400" />
          <span className="truncate">{pickedBy.length === 1 ? pickedBy[0] : `${pickedBy[0]} +${pickedBy.length - 1}`}</span>
        </span>
      )}
      {commentCount > 0 && (
        <span className="flex shrink-0 items-center gap-1 rounded-sm bg-black/40 px-2 py-0.5 backdrop-blur">
          <ChatIcon width={11} height={11} />
          {commentCount}
        </span>
      )}
    </div>
  );
}

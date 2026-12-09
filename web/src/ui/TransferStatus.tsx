import type { TransferOrder } from '@trap-anh/shared';

export const transferLabels = {
  PENDING: 'Chờ xác nhận',
  APPROVED: 'Đã xác nhận',
  REJECTED: 'Đã từ chối',
} satisfies Record<TransferOrder['status'], string>;

const tones = {
  PENDING: 'bg-amber-100 text-amber-900',
  APPROVED: 'bg-emerald-100 text-emerald-900',
  REJECTED: 'bg-red-100 text-red-900',
} satisfies Record<TransferOrder['status'], string>;

export function TransferStatus({ status }: { status: TransferOrder['status'] }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${tones[status]}`}>{transferLabels[status]}</span>;
}

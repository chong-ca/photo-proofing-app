import type { AlbumStatus } from '@proofing/shared';

export const STATUS_ORDER: AlbumStatus[] = ['DRAFT', 'SENT', 'SELECTING', 'SUBMITTED', 'EDITING', 'DELIVERED'];

export const STATUS_LABEL: Record<AlbumStatus, string> = {
  DRAFT: 'Nháp',
  SENT: 'Đã gửi',
  SELECTING: 'Đang chọn',
  SUBMITTED: 'Khách đã chốt',
  EDITING: 'Đang chỉnh sửa',
  DELIVERED: 'Đã giao',
};

export const STATUS_TONE: Record<AlbumStatus, string> = {
  DRAFT: 'bg-neutral-100 text-neutral-700',
  SENT: 'bg-sky-100 text-sky-800',
  SELECTING: 'bg-indigo-100 text-indigo-800',
  SUBMITTED: 'bg-amber-100 text-amber-900',
  EDITING: 'bg-fuchsia-100 text-fuchsia-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
};

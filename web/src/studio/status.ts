import type { AlbumStatus, AlbumSummary } from '@trap-anh/shared';

export const STORAGE_CLEANUP_LABEL = {
  scheduled: 'Sắp xoá ảnh khỏi kho',
  'in-progress': 'Đang dọn ảnh khỏi kho',
  purged: 'Đã xoá ảnh khỏi kho',
} satisfies Record<NonNullable<AlbumSummary['storageCleanup']>['state'], string>;

export function isStorageLocked(album: AlbumSummary): boolean {
  const state = album.storageCleanup?.state;
  return state === 'in-progress' || state === 'purged';
}

export const STATUS_ORDER: AlbumStatus[] = ['DRAFT', 'SENT', 'SELECTING', 'SUBMITTED', 'EDITING', 'DELIVERED'];

export function albumListPath(state: unknown): string {
  if (state && typeof state === 'object' && 'albumListStatus' in state) {
    const status = STATUS_ORDER.find((value) => value === state.albumListStatus);
    if (status) return `/studio?status=${status}`;
  }
  return '/studio';
}

export const STATUS_LABEL: Record<AlbumStatus, string> = {
  DRAFT: 'Nháp',
  SENT: 'Đã gửi',
  SELECTING: 'Đang chọn',
  SUBMITTED: 'Khách đã chốt',
  EDITING: 'Đang chỉnh sửa',
  DELIVERED: 'Đã giao',
};

export const STATUS_DOT: Record<AlbumStatus, string> = {
  DRAFT: 'bg-neutral-400',
  SENT: 'bg-sky-500',
  SELECTING: 'bg-indigo-500',
  SUBMITTED: 'bg-amber-500',
  EDITING: 'bg-fuchsia-500',
  DELIVERED: 'bg-emerald-500',
};

export const STATUS_TONE: Record<AlbumStatus, string> = {
  DRAFT: 'bg-neutral-200/70 text-neutral-700',
  SENT: 'bg-sky-100 text-sky-800',
  SELECTING: 'bg-indigo-100 text-indigo-800',
  SUBMITTED: 'bg-amber-100 text-amber-900',
  EDITING: 'bg-fuchsia-100 text-fuchsia-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
};

/** Studio bấm khoá khi khách đang chọn. Khách đã chốt cũng có lockedAt nhưng đó là khoá theo trạng thái. */
export function isManuallyLocked(album: { lockedAt: string | null; status: AlbumStatus }): boolean {
  return album.lockedAt !== null && (album.status === 'SENT' || album.status === 'SELECTING');
}

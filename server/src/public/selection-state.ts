import { ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';

export type ClosedReason = 'not-started' | 'submitted' | 'locked' | 'deadline-passed' | 'finished';

interface AlbumState {
  status: 'DRAFT' | 'SENT' | 'SELECTING' | 'SUBMITTED' | 'EDITING' | 'DELIVERED';
  lockedAt: Date | null;
  selectionDeadline: Date | null;
}

/** null = album đang nhận chọn ảnh, góp ý và chốt. */
export function closedReason(album: AlbumState, now: Date): ClosedReason | null {
  switch (album.status) {
    case 'DRAFT':
      return 'not-started';
    case 'SUBMITTED':
      return 'submitted';
    case 'EDITING':
    case 'DELIVERED':
      return 'finished';
    case 'SENT':
    case 'SELECTING':
      break;
  }
  if (album.lockedAt) return 'locked';
  // Đúng thời điểm hạn chót là đã hết hạn.
  if (album.selectionDeadline && now >= album.selectionDeadline) return 'deadline-passed';
  return null;
}

const MESSAGES: Record<ClosedReason, string> = {
  'not-started': 'Album chưa được gửi',
  submitted: 'Album đã chốt, liên hệ studio nếu cần chọn lại',
  locked: 'Album đang bị khoá',
  'deadline-passed': 'Đã quá hạn chọn ảnh',
  finished: 'Album đã chuyển sang khâu chỉnh sửa',
};

/** Quá hạn trả 403; album đã chốt/khoá/xong trả 423 Locked. */
export function assertSelectionOpen(album: AlbumState, now: Date): void {
  const reason = closedReason(album, now);
  if (!reason) return;
  if (reason === 'deadline-passed') throw new ForbiddenException(MESSAGES[reason]);
  throw new HttpException({ statusCode: HttpStatus.LOCKED, message: MESSAGES[reason], reason }, HttpStatus.LOCKED);
}

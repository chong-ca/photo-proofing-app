import { useState } from 'react';
import type { PublicAlbum } from '@proofing/shared';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { NameForm } from './NameForm';

const storageKey = (token: string) => `proofing:welcomed:${token}`;

function readSeen(token: string): boolean {
  try {
    return localStorage.getItem(storageKey(token)) === '1';
  } catch {
    // Safari ẩn danh có thể chặn localStorage: coi như chưa xem, cùng lắm hiện hướng dẫn thêm lần nữa.
    return false;
  }
}

export interface WelcomeState {
  open: boolean;
  dismiss: () => void;
}

/** Màn hướng dẫn 1 lần cho người mới vào: chưa khai tên, album còn mở, chưa từng bấm qua trên máy này. */
export function useWelcome(token: string, album: PublicAlbum): WelcomeState {
  const [seen, setSeen] = useState(() => readSeen(token));
  return {
    open: !seen && album.me === null && album.selectionOpen,
    dismiss: () => {
      setSeen(true);
      try {
        localStorage.setItem(storageKey(token), '1');
      } catch {
        // Không lưu được thì thôi, chỉ ảnh hưởng việc hiện lại hướng dẫn.
      }
    },
  };
}

export function WelcomeDialog({ token, album, state }: { token: string; album: PublicAlbum; state: WelcomeState }) {
  const quotaText = album.quota === null ? 'bao nhiêu ảnh tuỳ thích' : `tối đa ${album.quota} ảnh`;
  return (
    <Dialog open={state.open} title={`Chào mừng đến album “${album.title}”`} onClose={state.dismiss}>
      <ol className="mb-4 flex list-decimal flex-col gap-1.5 pl-5 text-sm text-neutral-700">
        <li>
          Bấm dấu <span className="font-semibold">✓</span> ở góc ảnh để chọn, cả nhà được chọn {quotaText}.
        </li>
        <li>Mở ảnh để góp ý chỉnh sửa, có thể vẽ khoanh vùng lên ảnh.</li>
        <li>
          Chọn xong bấm <span className="font-semibold">Chốt</span> để gửi danh sách cho {album.studio.name}.
        </li>
      </ol>
      <NameForm
        token={token}
        mode="join"
        submitLabel="Bắt đầu chọn ảnh"
        onDone={state.dismiss}
        secondary={
          <button type="button" className={btn.secondary} onClick={state.dismiss}>
            Xem trước đã
          </button>
        }
      />
    </Dialog>
  );
}

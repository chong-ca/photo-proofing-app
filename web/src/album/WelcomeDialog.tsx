import { useState } from 'react';
import type { PublicAlbum } from '@trap-anh/shared';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { HeartIcon } from '../ui/icons';
import { PRODUCT_NAME } from '../ui/product-brand';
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
    <Dialog open={state.open} title={`Chào mừng đến ${PRODUCT_NAME}`} onClose={state.dismiss}>
      <p className="mb-4 text-sm text-neutral-700">
        <span className="font-semibold">{album.studio.name}</span> gửi bạn album{' '}
        <span className="font-semibold">“{album.title}”</span> để xem và chọn ảnh.
      </p>
      {album.welcomeMessage && (
        <p className="mb-4 whitespace-pre-wrap rounded-field bg-neutral-50 p-3 text-sm text-neutral-700">{album.welcomeMessage}</p>
      )}
      <ol className="mb-5 flex flex-col gap-3 text-sm text-neutral-700">
        <Step n={1}>
          Thả tim <HeartIcon filled width={14} height={14} className="inline -mt-0.5 text-rose-500" /> ở góc ảnh (hoặc chạm
          đúp khi xem ảnh lớn) để chọn, cả nhà được chọn {quotaText}.
        </Step>
        <Step n={2}>Mở ảnh để góp ý chỉnh sửa, có thể vẽ khoanh vùng lên ảnh.</Step>
        <Step n={3}>
          Chọn xong bấm <span className="font-semibold">Chốt</span> để gửi danh sách cho {album.studio.name}.
        </Step>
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

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-xs font-semibold text-neutral-600">
        {n}
      </span>
      <span className="pt-0.5">{children}</span>
    </li>
  );
}

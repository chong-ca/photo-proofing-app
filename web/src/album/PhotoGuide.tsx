import type { ReactNode } from 'react';
import { btn } from '../ui/button';

export const PHOTO_GUIDE_SEEN_KEY = 'trap-anh:album:photo-guide-v2-seen';

export function hasSeenPhotoGuide(): boolean {
  try {
    return localStorage.getItem(PHOTO_GUIDE_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberPhotoGuide(): void {
  try {
    localStorage.setItem(PHOTO_GUIDE_SEEN_KEY, '1');
  } catch {
    // Khách vẫn đóng được hướng dẫn trong lượt mở album hiện tại.
  }
}

export interface PhotoGuideStep {
  id: 'pick' | 'navigate' | 'comment' | 'draw' | 'print' | 'download';
  title: string;
  detail: ReactNode;
}

export function photoGuideSteps({ canGesture, canNavigate, printLabels, allowDownload }: {
  canGesture: boolean;
  canNavigate: boolean;
  printLabels: string[];
  allowDownload: boolean;
}): PhotoGuideStep[] {
  const steps: PhotoGuideStep[] = [{
    id: 'pick',
    title: 'Chọn ảnh bằng nút tim',
    detail: <>
      Bấm <strong>tim</strong> dưới ảnh để chọn, bấm lại để bỏ chọn.
      {canGesture && <> Bạn cũng có thể <strong>chạm đúp</strong> trên điện thoại hoặc <strong>nhấp đúp</strong> trên máy tính để thả tim.</>}
    </>,
  }];
  if (canNavigate) steps.push({
    id: 'navigate',
    title: 'Xem ảnh trước hoặc ảnh tiếp theo',
    detail: canGesture
      ? <>Trên ảnh ở kích thước gốc, <strong>vuốt sang trái</strong> để xem ảnh tiếp theo hoặc <strong>vuốt sang phải</strong> để về ảnh trước. Trên máy tính, dùng nút mũi tên hai bên hoặc phím <strong>← →</strong>.</>
      : <>Dùng nút mũi tên hai bên hoặc phím <strong>← →</strong> để chuyển ảnh.</>,
  });
  steps.push({
    id: 'comment',
    title: 'Mở góp ý trên ảnh',
    detail: <>Bấm <strong>Góp ý</strong> để mở khung trao đổi, viết yêu cầu rồi bấm <strong>Gửi góp ý</strong>.</>,
  });
  if (canGesture) steps.push({
    id: 'draw',
    title: 'Khoanh vùng cần chỉnh',
    detail: <>Bấm <strong>Vẽ lên ảnh</strong>, vẽ quanh chỗ cần chỉnh rồi bấm <strong>Xong vẽ</strong>. Bấm <strong>Gửi góp ý</strong> để gửi kèm nét vẽ cho studio.</>,
  });
  if (printLabels.length > 0) steps.push({
    id: 'print',
    title: 'Chọn ảnh in',
    detail: <>Bấm <strong>{printLabels.join(' hoặc ')}</strong> ngay dưới ảnh. Số bên cạnh cho biết đã dùng bao nhiêu suất của từng loại. Bấm lại để bỏ đánh dấu.</>,
  });
  if (allowDownload) steps.push({
    id: 'download',
    title: 'Tải riêng ảnh này',
    detail: <>Bấm nút <strong>Tải ảnh này</strong> ở góc dưới để lưu ảnh đang xem.</>,
  });
  return steps;
}

export function PhotoGuide({ id, step, index, total, advance, back, onClose }: {
  id: string;
  step: PhotoGuideStep;
  index: number;
  total: number;
  advance?: (() => void) | undefined;
  back?: (() => void) | undefined;
  onClose: () => void;
}) {
  return (
    <aside className="absolute bottom-full right-2 z-10 mb-2 w-[calc(100%-1rem)] max-h-[max(6rem,calc(100dvh-10rem))] max-w-sm overflow-y-auto rounded-2xl bg-surface p-4 text-neutral-900 shadow-2xl ring-1 ring-neutral-200 sm:right-4" aria-label="Hướng dẫn thao tác trên ảnh">
      <div id={id} aria-live="polite">
        <p className="text-xs font-semibold tabular-nums text-neutral-600">{index + 1}/{total}</p>
        <h2 className="mt-1 text-base font-semibold">{step.title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-neutral-700">{step.detail}</p>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={`${btn.ghost} px-2`} onClick={onClose}>Bỏ qua</button>
        <div className="ml-auto flex gap-2">
          {back && <button type="button" className={`${btn.secondary} px-3`} onClick={back}>Quay lại</button>}
          {advance && <button type="button" className={`${btn.primary} px-3`} onClick={advance}>{index === total - 1 ? 'Hoàn tất' : 'Tiếp theo'}</button>}
        </div>
      </div>
    </aside>
  );
}

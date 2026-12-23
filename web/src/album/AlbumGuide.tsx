import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { PublicAlbum } from '@trap-anh/shared';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { useGuideSpotlight } from '../ui/use-guide-spotlight';

export const ALBUM_GUIDE_SEEN_KEY = 'trap-anh:album:guide-seen';

export function hasSeenAlbumGuide(): boolean {
  try {
    return localStorage.getItem(ALBUM_GUIDE_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberAlbumGuide(): void {
  try {
    localStorage.setItem(ALBUM_GUIDE_SEEN_KEY, '1');
  } catch {
    // Khách vẫn bỏ qua được trong lượt mở album hiện tại.
  }
}

interface GuideStep {
  anchor: string;
  title: string;
  detail: ReactNode;
}

function albumGuideSteps(album: PublicAlbum): GuideStep[] {
  const steps: GuideStep[] = [
    { anchor: 'filters', title: 'Duyệt ảnh trong album', detail: 'Dùng bộ lọc và mục sắp xếp để tìm ảnh. Bấm vào một ảnh để xem lớn.' },
  ];

  if (album.selectionOpen && album.photos.length > 0) {
    steps.push(
      { anchor: 'pick', title: 'Chọn ảnh bằng nút tim', detail: <>Bấm tim ở góc ảnh để chọn, bấm lại để bỏ chọn. Bộ lọc <strong>Đã chọn</strong> gom ảnh cả nhà đã chọn.</> },
      {
        anchor: 'photo',
        title: 'Mở ảnh để xem chi tiết',
        detail: 'Bấm vào một ảnh để xem lớn và dùng các thao tác riêng cho ảnh đó.',
      },
      { anchor: 'quota', title: 'Kiểm tra số lượng và chốt', detail: <>Xem số ảnh đã chọn ở góc dưới. Sau khi chọn ảnh, bấm <strong>Chốt</strong> ở đầu album, kiểm tra danh sách rồi bấm <strong>Chốt và gửi studio</strong>.</> },
    );
  }

  if (album.photos.some((photo) => photo.edited)) {
    steps.push({ anchor: 'edited', title: 'So sánh ảnh đã chỉnh sửa', detail: <>Mở ảnh có nhãn <strong>Đã sửa</strong> rồi kéo thanh so sánh để xem trước và sau khi chỉnh.</> });
  }
  if (album.allowDownload) {
    steps.push({ anchor: 'download', title: 'Tải ảnh về máy', detail: <>Bấm <strong>Tải ảnh</strong> ở đầu album để chọn bộ ảnh. Bạn cũng có thể tải riêng từng ảnh khi mở ảnh lớn.</> });
  }
  steps.push({
    anchor: 'share',
    title: 'Chia sẻ album',
    detail: <>Bấm <strong>Chia sẻ</strong> rồi chọn <strong>Sao chép link</strong>.{album.viewOnlyToken && <> Bật <strong>Chỉ xem ảnh</strong> để gửi link xem cho bạn bè.</>}</>,
  });
  return steps;
}

export function AlbumGuide({ album, albumRef, onClose }: {
  album: PublicAlbum;
  albumRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const initialScroll = useRef<number | null>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const steps = albumGuideSteps(album);
  const current = Math.min(index, steps.length - 1);
  const step = steps[current]!;
  const last = current === steps.length - 1;

  useLayoutEffect(() => {
    initialScroll.current ??= window.scrollY;
  }, []);

  const rect = useGuideSpotlight(
    albumRef, `[data-album-guide~="${step.anchor}"]`,
    ['filters', 'pick', 'photo', 'edited'].includes(step.anchor),
  );

  function finish() {
    const top = initialScroll.current;
    if (top !== null && top !== window.scrollY) window.scrollTo({ top, behavior: 'instant' });
    onClose();
  }

  return (
    <Dialog open title={step.title} onClose={finish} spotlight={{ rect, progress: `${current + 1}/${steps.length}` }}>
      <p className="text-sm leading-relaxed text-neutral-700" aria-live="polite">{step.detail}</p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={`${btn.ghost} px-1`} onClick={finish}>Bỏ qua</button>
        <div className="ml-auto flex flex-wrap gap-2">
          {current > 0 && (
            <button type="button" className={`${btn.secondary} px-3`} onClick={() => {
              if (current === 1) nextButton.current?.focus({ preventScroll: true });
              setIndex(current - 1);
            }}>Quay lại</button>
          )}
          <button ref={nextButton} type="button" className={`${btn.primary} px-3`} data-dialog-autofocus onClick={last ? finish : () => setIndex(current + 1)}>
            {last ? 'Hoàn tất' : 'Tiếp theo'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

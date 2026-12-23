import { useRef, useState, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import { matchPath, useLocation } from 'react-router';
import type { AlbumDetail } from '@trap-anh/shared';
import { albumKey, studioApi } from '../api/studio';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { useGuideSpotlight } from '../ui/use-guide-spotlight';
import { isStorageLocked } from './status';

interface GuideStep {
  target?: string;
  title: string;
  detail: string;
}

const step = (target: string | undefined, title: string, detail: string): GuideStep => ({ ...(target ? { target } : {}), title, detail });

const listSteps: GuideStep[] = [
  step('create', 'Tạo album cho khách', 'Bấm Tạo album, chọn gói chụp, đặt tên khách nhìn thấy và kiểm tra số ảnh được chọn. Đặt hạn chọn, hạn lưu trữ và mã PIN (nếu cần). Tạo xong, Studio sẽ chuyển sang tab Upload.'),
  step('search', 'Tìm và theo dõi album', 'Tìm theo tên hoặc mã album. Khi đã có album, lọc theo trạng thái để biết album nào đang chọn, khách đã chốt, đang chỉnh sửa hoặc đã giao.'),
  step('notifications', 'Nhận thông báo từ khách', 'Bấm biểu tượng chuông để xem các cập nhật như khách chốt album, góp ý hoặc yêu cầu thêm ảnh. Mở thông báo để đến đúng album hoặc ảnh liên quan.'),
  step(undefined, 'Quy trình giao ảnh', 'Mở album → Upload ảnh gốc → Gửi cho khách và copy link. Khi khách chốt, xuất danh sách ảnh cần sửa, xử lý góp ý, upload bản chỉnh sửa rồi đánh dấu đã giao. Mở Hướng dẫn trong từng album để xem thao tác chi tiết.'),
];

const settingsSteps: GuideStep[] = [
  step('studio-profile', 'Thiết lập thương hiệu của Studio', 'Thêm logo, tên, thông tin liên hệ và chọn màu chủ đạo. Xem trước giao diện album khách rồi bấm Lưu nếu đã ưng ý.'),
  step('studio-album-packages', 'Tạo gói chụp dùng lại', 'Tạo gói với tên, màu nhận diện, số ảnh được chọn, suất ảnh in và số ngày chọn. Khi tạo album mới, chọn gói để điền sẵn các thông số.'),
  step('studio-feedback-tags', 'Chuẩn hoá góp ý của khách', 'Thêm, đổi thứ tự hoặc xoá các tag góp ý nhanh để khách dễ mô tả phần cần chỉnh trên từng ảnh.'),
];

const billingSteps: GuideStep[] = [
  step('billing-current', 'Kiểm tra gói đang dùng', 'Xem số album đã tạo trong tháng, giới hạn của gói và ngày hết hạn nếu có.'),
  step('billing-plans', 'Chọn hoặc gia hạn gói', 'Chọn gói phù hợp và kiểm tra lại thông tin trước khi tạo đơn. Nếu chuyển khoản đang mở, hệ thống sẽ cung cấp thông tin thanh toán.'),
  step('billing-history', 'Theo dõi thanh toán', 'Theo dõi trạng thái đơn trong Lịch sử thanh toán. Gói chỉ được kích hoạt sau khi quản trị viên xác nhận đã nhận tiền.'),
];

function albumSteps(album: AlbumDetail, requestedTab: string | null): GuideStep[] {
  const locked = isStorageLocked(album);
  const tab = requestedTab === 'settings' ? 'settings'
    : !locked && (requestedTab === 'upload' || (!requestedTab && album.photoCount === 0)) ? 'upload' : 'photos';
  const steps: GuideStep[] = [];
  const settings = step('settings-tab', 'Điều chỉnh cài đặt album', locked
    ? 'Tab Cài đặt vẫn cho xem thông tin album; hạn lưu trữ không còn sửa được khi đã bắt đầu dọn ảnh.'
    : 'Mở tab Cài đặt để quản lý gói chụp, hạn chọn và lưu trữ, PIN và quyền tải ảnh. Bấm Lưu thay đổi sau khi chỉnh.');
  const photos = step(tab === 'photos' ? 'photo-filters' : 'photos-tab', 'Xem ảnh khách chọn và góp ý', 'Mở tab Ảnh, lọc Khách chọn, Ảnh in (nếu có), Có góp ý hoặc Cần xử lý. Mở từng ảnh để đọc, trả lời góp ý và đánh dấu đã xử lý.');
  const exportList = step('export', 'Xuất danh sách để chỉnh sửa', 'Bấm Xuất danh sách và chọn ảnh khách đã chọn hoặc ảnh in. Copy chuỗi lọc cho Lightroom / Capture One, hoặc tải TXT, CSV để làm hậu kỳ.');
  const copyLink = step('copy-link', 'Chia sẻ link album', 'Bấm Copy link khách để lấy link album. Gửi kèm mã PIN nếu đã đặt. Khách có thể xem ảnh và thao tác theo trạng thái album.');
  const upload = (edited: boolean): GuideStep[] => tab === 'upload' ? [
    step('upload-kind', 'Chọn loại ảnh upload', 'Chọn Ảnh gốc để gửi khách chọn, hoặc Bản chỉnh sửa khi đã retouch. Bản sửa khớp tên sẽ tự ghép; nếu không khớp hoặc trùng tên, chọn ảnh gốc trong danh sách chờ.'),
    step('upload-files', 'Đưa ảnh lên album', 'Kéo thả hoặc chọn ảnh từ máy; với ảnh gốc có thể nhập từ Google Drive. Đợi ảnh tải xong và xử lý các file lỗi trước khi chuyển bước.'),
  ] : [step('upload-tab', edited ? 'Upload bản chỉnh sửa' : 'Upload ảnh gốc', edited
    ? 'Mở tab Upload, chọn Bản chỉnh sửa. Các ảnh khớp tên được ghép tự động; xử lý những file cần ghép thủ công trước khi giao.'
    : 'Mở tab Upload, chọn Ảnh gốc rồi tải ảnh từ máy hoặc nhập từ Google Drive. Đợi quá trình tải hoàn tất.')];

  if (locked) {
    steps.push(step('storage', 'Kiểm tra trạng thái lưu trữ', 'Album đã bắt đầu dọn ảnh hoặc đã xoá ảnh khỏi kho. Bạn vẫn xem được danh sách ảnh, lượt chọn và góp ý; không thể upload hay giao ảnh từ album này.'));
    if (album.photoCount > 0) steps.push(photos, exportList);
  } else if (album.status === 'DRAFT') {
    steps.push(...upload(false));
    if (album.photoCount > 0) steps.push(step('cover', 'Chọn và căn ảnh bìa', 'Dùng Chọn ảnh bìa hoặc Đổi ảnh bìa, kéo để căn vùng hiển thị rồi lưu. Đây là ảnh khách nhìn thấy khi mở album.'));
    steps.push(step('action-send', 'Gửi album cho khách', album.photoCount === 0
      ? 'Upload ít nhất một ảnh để mở nút Gửi cho khách. Sau khi xác nhận gửi, bấm Copy link khách và gửi link (kèm PIN nếu có).'
      : 'Bấm Gửi cho khách và xác nhận. Sau đó bấm Copy link khách, gửi link cùng PIN nếu album có đặt mã.'));
  } else if (album.status === 'SENT' || album.status === 'SELECTING') {
    steps.push(copyLink, photos);
    if (album.extraPhotoRequest?.status === 'PENDING') steps.push(step('extra-photos', 'Phản hồi yêu cầu thêm ảnh', 'Kiểm tra số ảnh khách yêu cầu. Khi album còn mở để chọn, bạn có thể Chấp nhận để tăng số ảnh trong gói hoặc Từ chối.'));
    steps.push(step(album.lockedAt ? 'action-unlock' : 'action-lock', album.lockedAt ? 'Mở lại album đang khoá' : 'Quản lý thời gian chọn', album.lockedAt
      ? 'Bấm Mở khoá nếu muốn khách tiếp tục chọn và góp ý.'
      : 'Đợi khách chốt danh sách. Chỉ dùng Khoá album nếu cần tạm dừng việc chọn và góp ý; khách vẫn xem được ảnh.'));
    if (album.photoCount > 0) steps.push(exportList);
  } else if (album.status === 'SUBMITTED') {
    steps.push(photos);
    if (album.photoCount > 0) steps.push(exportList);
    steps.push(step('action-start-editing', 'Chốt danh sách trước khi sửa', 'Nếu khách cần đổi lựa chọn, dùng Mở lại cho khách chọn. Khi đã thống nhất, bấm Bắt đầu chỉnh sửa; sau đó không thể mở lại để khách chọn.'));
  } else if (album.status === 'EDITING') {
    steps.push(photos);
    if (album.photoCount > 0) steps.push(exportList);
    steps.push(...upload(true), step('action-deliver', 'Giao ảnh chỉnh sửa', 'Kiểm tra các ảnh đã chỉnh và góp ý cần xử lý, sau đó bấm Đánh dấu đã giao và xác nhận. Khách sẽ xem và so sánh bản gốc với bản chỉnh sửa.'));
  } else {
    steps.push(step(tab === 'photos' ? 'photo-filters' : 'photos-tab', 'Kiểm tra ảnh đã giao', 'Dùng bộ lọc Đã sửa để kiểm tra bản chỉnh sửa. Khách xem được bản đã giao và có thể tải ảnh nếu bạn cho phép trong cài đặt album.'), copyLink);
    if (album.photoCount > 0) steps.push(exportList);
  }
  // Ưu tiên nội dung của tab đang mở, nhưng giữ nguyên trình tự các khâu còn lại.
  if (tab === 'settings') steps.unshift(settings);
  else steps.push(settings);
  if (tab === 'upload' && !locked && album.status !== 'DRAFT') {
    const uploadSteps = upload(album.status === 'EDITING' || album.status === 'DELIVERED');
    return [...uploadSteps, ...steps.filter((item) => item.target !== 'upload-kind' && item.target !== 'upload-files')];
  }
  return steps;
}

export function StudioGuide({ root, onClose }: { root: RefObject<HTMLElement | null>; onClose: () => void }) {
  const location = useLocation();
  const requestedTab = new URLSearchParams(location.search).get('tab');
  const detailId = matchPath('/studio/albums/:albumId', location.pathname)?.params.albumId;
  const album = useQuery({ queryKey: albumKey(detailId ?? ''), queryFn: ({ signal }) => studioApi.album(detailId ?? '', signal), enabled: false });
  // Đọc cùng cache với trang chi tiết; hướng dẫn không tạo request riêng hay thay đổi dữ liệu.
  const steps = detailId && detailId !== 'new'
    ? album.data ? albumSteps(album.data, requestedTab) : [step(undefined, 'Hướng dẫn album', 'Mở một album đã tải thành công để xem hướng dẫn theo trạng thái và các thao tác có sẵn.')]
    : matchPath('/studio/settings', location.pathname) ? settingsSteps
      : matchPath('/studio/billing', location.pathname) ? billingSteps : listSteps;
  const [index, setIndex] = useState(0);
  const [initialScroll] = useState(() => window.scrollY);
  const next = useRef<HTMLButtonElement>(null);
  const current = Math.min(index, steps.length - 1);
  const active = steps[current]!;
  const last = current === steps.length - 1;
  const selector = active.target ? `[data-studio-guide="${active.target}"]` : '[data-studio-guide="no-target"]';
  const rect = useGuideSpotlight(root, selector, Boolean(active.target), location.key);

  function finish() {
    if (window.scrollY !== initialScroll) window.scrollTo({ top: initialScroll, behavior: 'instant' });
    onClose();
  }

  return (
    <Dialog open title={active.title} onClose={finish} spotlight={{ rect, progress: `Hướng dẫn Studio · ${current + 1}/${steps.length}` }} showClose>
      <div className="mb-4 flex gap-1" aria-hidden="true">
        {steps.map((_, i) => <span key={i} className={`h-1 flex-1 rounded-full ${i <= current ? 'bg-primary' : 'bg-neutral-200'}`} />)}
      </div>
      <p className="text-sm leading-relaxed text-neutral-700" aria-live="polite">{active.detail}</p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={`${btn.ghost} px-2`} onClick={finish}>Bỏ qua</button>
        <div className="ml-auto flex flex-wrap gap-2">
          {current > 0 && <button type="button" className={`${btn.secondary} px-3`} onClick={() => {
            if (current === 1) next.current?.focus({ preventScroll: true });
            setIndex(current - 1);
          }}>Quay lại</button>}
          <button ref={next} data-dialog-autofocus type="button" className={`${btn.primary} px-3`} onClick={() => last ? finish() : setIndex(current + 1)}>{last ? 'Hoàn tất' : 'Tiếp theo'}</button>
        </div>
      </div>
    </Dialog>
  );
}

export type Lang = 'vi' | 'en';

interface TitledText {
  title: string;
  body: string;
}

export interface LandingCopy {
  /** Tiêu đề tab trình duyệt. */
  pageTitle: string;
  nav: { features: string; how: string; pricing: string; faq: string; login: string; register: string; switchLabel: string };
  hero: { badge: string; title: string; subtitle: string; primaryCta: string; secondaryCta: string; note: string };
  demo: { albumTitle: string; hint: string; picked: (count: number) => string; pick: (n: number) => string; unpick: (n: number) => string };
  compare: { title: string; oldTitle: string; oldItems: string[]; newTitle: string; newItems: string[] };
  how: { title: string; steps: TitledText[] };
  features: { title: string; subtitle: string; items: TitledText[] };
  brand: { title: string; body: string; points: string[] };
  pricing: {
    title: string;
    subtitle: string;
    free: string;
    perYear: string;
    albums: (count: number) => string;
    unlimited: string;
    included: string[];
    cta: string;
  };
  faq: { title: string; items: { q: string; a: string }[] };
  cta: { title: string; body: string; button: string };
  footer: { tagline: string; rights: string };
}

const vi: LandingCopy = {
  pageTitle: 'Photo Proofing – Gửi ảnh cho khách chọn, gọn trong một đường link',
  nav: {
    features: 'Tính năng',
    how: 'Cách dùng',
    pricing: 'Bảng giá',
    faq: 'Hỏi đáp',
    login: 'Đăng nhập',
    register: 'Dùng thử miễn phí',
    switchLabel: 'Ngôn ngữ',
  },
  hero: {
    badge: 'Dành cho studio và nhiếp ảnh gia',
    title: 'Khách chọn ảnh bằng một lần thả tim',
    subtitle:
      'Tải ảnh lên, gửi một đường link. Khách mở trên điện thoại, thả tim tấm muốn sửa và ghi chú ngay trên từng ảnh. Bạn nhận danh sách đã chốt, không còn dò tên file qua tin nhắn.',
    primaryCta: 'Tạo tài khoản studio',
    secondaryCta: 'Xem cách hoạt động',
    note: 'Bắt đầu miễn phí · Khách không cần tạo tài khoản',
  },
  demo: {
    albumTitle: 'Cưới Minh & Lan',
    hint: 'Thử bấm vào tim',
    picked: (count) => `Đã chọn ${count} ảnh`,
    pick: (n) => `Chọn ảnh ${n}`,
    unpick: (n) => `Bỏ chọn ảnh ${n}`,
  },
  compare: {
    title: 'Bớt một vòng nhắn tin qua lại',
    oldTitle: 'Cách cũ: thư mục chia sẻ và tin nhắn',
    oldItems: [
      'Khách gõ lại từng tên file, dễ sót và dễ nhầm',
      'Yêu cầu chỉnh sửa nằm rải rác trong nhiều cuộc trò chuyện',
      'Khách chọn quá số ảnh trong gói mà không ai hay',
      'Đã chốt rồi vẫn đổi ý, không biết bản nào là cuối',
    ],
    newTitle: 'Với Photo Proofing',
    newItems: [
      'Khách thả tim, bạn nhận đúng danh sách tên file',
      'Góp ý gắn vào từng tấm ảnh, kèm nhãn chỉnh sửa có sẵn',
      'Đặt số ảnh được chọn, hệ thống tự nhắc khi vượt',
      'Khách chốt là album khoá, chỉ bạn mở lại được',
    ],
  },
  how: {
    title: 'Ba bước, từ buổi chụp tới danh sách ảnh cần sửa',
    steps: [
      { title: 'Tạo album và tải ảnh', body: 'Đặt số ảnh được chọn, hạn chọn và mã PIN nếu cần. Ảnh tải thẳng từ máy tính, chia theo thư mục.' },
      { title: 'Gửi link cho khách', body: 'Khách mở link trên điện thoại hay máy tính, nhập tên là xem được. Nhiều người trong gia đình cùng chọn một album.' },
      { title: 'Nhận danh sách đã chốt', body: 'Xem ai chọn tấm nào, đọc góp ý, xuất danh sách tên file để lọc trong Lightroom rồi giao ảnh đã sửa.' },
    ],
  },
  features: {
    title: 'Đủ cho cả quy trình chọn ảnh',
    subtitle: 'Mỗi tính năng sinh ra từ một việc studio vẫn phải làm tay mỗi ngày.',
    items: [
      { title: 'Thả tim để chọn', body: 'Chạm đúp hoặc bấm tim. Bộ đếm cho khách biết đã chọn bao nhiêu trên số ảnh trong gói.' },
      { title: 'Góp ý trên từng ảnh', body: 'Khách viết ghi chú hoặc chọn nhãn như "Làm mịn da", "Xoá phông". Bạn trả lời ngay trong ảnh đó.' },
      { title: 'Khoá sau khi chốt', body: 'Khách gửi lựa chọn là album khoá lại. Cần đổi thì bạn mở khoá, không lo danh sách bị sửa lén.' },
      { title: 'Hạn chọn và mã PIN', body: 'Đặt hạn để khách không để lâu. Thêm mã PIN cho album riêng tư.' },
      { title: 'Xuất tên file cho Lightroom', body: 'Sao chép danh sách tên file đã chọn, dán vào ô tìm kiếm của Lightroom để lọc trong vài giây.' },
      { title: 'Giao ảnh, so trước và sau', body: 'Tải bản đã sửa lên cùng album. Khách kéo thanh so sánh để xem trước và sau, rồi tải về.' },
    ],
  },
  brand: {
    title: 'Trang chọn ảnh mang tên studio của bạn',
    body: 'Khách thấy logo, màu sắc và thông tin liên hệ của studio, không phải của chúng tôi.',
    points: ['Logo và màu thương hiệu riêng', 'Ảnh bìa cho từng album', 'Số điện thoại, địa chỉ, website ở cuối trang'],
  },
  pricing: {
    title: 'Bảng giá',
    subtitle: 'Bắt đầu miễn phí, nâng gói khi studio nhận nhiều khách hơn.',
    free: 'Miễn phí',
    perYear: '/ năm',
    albums: (count) => `${count} album mỗi tháng`,
    unlimited: 'Không giới hạn album',
    included: ['Không giới hạn khách xem', 'Góp ý và nhãn chỉnh sửa', 'Logo và màu thương hiệu'],
    cta: 'Bắt đầu',
  },
  faq: {
    title: 'Câu hỏi thường gặp',
    items: [
      { q: 'Khách có cần cài ứng dụng hay tạo tài khoản không?', a: 'Không. Khách mở link bằng trình duyệt, nhập tên để studio biết ai đang chọn, rồi bắt đầu thả tim.' },
      { q: 'Nhiều người có chọn chung một album được không?', a: 'Được. Mỗi người nhập tên riêng, studio thấy rõ ai đã chọn tấm nào.' },
      { q: 'Khách chọn quá số ảnh trong gói thì sao?', a: 'Khách vẫn thả tim thoải mái trong lúc xem, nhưng phải bỏ bớt cho đúng số ảnh thì mới chốt được.' },
      { q: 'Người lạ có xem được album không?', a: 'Chỉ người có link mới mở được album. Bạn có thể đặt thêm mã PIN và khoá album bất kỳ lúc nào.' },
      { q: 'Tôi lấy danh sách ảnh đã chọn bằng cách nào?', a: 'Trong trang album, bấm xuất danh sách để sao chép tên file, dùng lọc ảnh trong Lightroom hoặc phần mềm bạn quen.' },
      { q: 'Nâng gói như thế nào?', a: 'Liên hệ với chúng tôi, gói mới được kích hoạt cho tài khoản studio của bạn mà không mất dữ liệu.' },
    ],
  },
  cta: {
    title: 'Gửi album đầu tiên trong hôm nay',
    body: 'Tạo tài khoản, tải ảnh lên và gửi link cho khách chỉ trong vài phút.',
    button: 'Tạo tài khoản miễn phí',
  },
  footer: { tagline: 'Chọn ảnh, góp ý và giao ảnh trong một đường link.', rights: 'Bảo lưu mọi quyền.' },
};

const en: LandingCopy = {
  pageTitle: 'Photo Proofing – Client photo selection in a single link',
  nav: {
    features: 'Features',
    how: 'How it works',
    pricing: 'Pricing',
    faq: 'FAQ',
    login: 'Log in',
    register: 'Start free',
    switchLabel: 'Language',
  },
  hero: {
    badge: 'For studios and photographers',
    title: 'Clients pick their photos with a heart',
    subtitle:
      'Upload the shoot and send one link. Clients open it on their phone, heart the photos they want retouched and leave notes on each one. You get a final list instead of filenames scattered across chats.',
    primaryCta: 'Create a studio account',
    secondaryCta: 'See how it works',
    note: 'Free to start · Clients never need an account',
  },
  demo: {
    albumTitle: 'Minh & Lan Wedding',
    hint: 'Try tapping a heart',
    picked: (count) => (count === 1 ? '1 photo selected' : `${count} photos selected`),
    pick: (n) => `Select photo ${n}`,
    unpick: (n) => `Unselect photo ${n}`,
  },
  compare: {
    title: 'Skip the back-and-forth',
    oldTitle: 'The old way: shared folders and chat',
    oldItems: [
      'Clients retype filenames one by one, with typos and gaps',
      'Retouch requests end up buried in several chat threads',
      'Clients go over their package and nobody notices',
      'Selections keep changing after they were "final"',
    ],
    newTitle: 'With Photo Proofing',
    newItems: [
      'Clients tap a heart and you get the exact filenames',
      'Feedback lives on each photo, with ready-made retouch tags',
      'Set a selection limit and the app flags anything over it',
      'Once a client submits, the album locks until you reopen it',
    ],
  },
  how: {
    title: 'Three steps from shoot to retouch list',
    steps: [
      { title: 'Create an album and upload', body: 'Set the selection limit, a deadline and an optional PIN. Upload straight from your computer and organise by folder.' },
      { title: 'Send the link', body: 'Clients open it on any phone or laptop and enter their name to start. A whole family can choose in the same album.' },
      { title: 'Collect the final list', body: 'See who picked what, read the notes, export the filenames to filter in Lightroom, then deliver the edits.' },
    ],
  },
  features: {
    title: 'Everything the proofing round needs',
    subtitle: 'Each feature replaces something studios still do by hand.',
    items: [
      { title: 'Heart to select', body: 'Double-tap or hit the heart. A counter shows clients how many they have picked out of their package.' },
      { title: 'Notes on every photo', body: 'Clients write a note or pick tags like "Smooth skin" or "Blur background". You reply right on that photo.' },
      { title: 'Locked after submit', body: 'Submitting locks the album. If the client needs a change, you unlock it, so the list never shifts behind your back.' },
      { title: 'Deadlines and PINs', body: 'Add a deadline so selections do not drag on, and a PIN for private albums.' },
      { title: 'Filename export for Lightroom', body: 'Copy the selected filenames and paste them into the Lightroom search box to filter in seconds.' },
      { title: 'Deliver with before and after', body: 'Upload the edits to the same album. Clients drag a slider to compare before and after, then download.' },
    ],
  },
  brand: {
    title: 'A gallery that carries your studio name',
    body: 'Clients see your logo, your colour and your contact details, not ours.',
    points: ['Your own logo and brand colour', 'A cover photo for every album', 'Phone, address and website in the footer'],
  },
  pricing: {
    title: 'Pricing',
    subtitle: 'Start free and upgrade when the bookings grow. Prices are in Vietnamese dong.',
    free: 'Free',
    perYear: '/ year',
    albums: (count) => (count === 1 ? '1 album per month' : `${count} albums per month`),
    unlimited: 'Unlimited albums',
    included: ['Unlimited client viewers', 'Photo notes and retouch tags', 'Logo and brand colour'],
    cta: 'Get started',
  },
  faq: {
    title: 'Frequently asked questions',
    items: [
      { q: 'Do clients need an app or an account?', a: 'No. They open the link in a browser, enter a name so you know who is choosing, and start tapping hearts.' },
      { q: 'Can several people choose in one album?', a: 'Yes. Each person enters their own name and you can see exactly who picked which photo.' },
      { q: 'What if a client picks more than their package allows?', a: 'They can heart freely while browsing, but they have to trim the selection down to the limit before submitting.' },
      { q: 'Can strangers see an album?', a: 'Only people with the link can open it. You can add a PIN and lock the album at any time.' },
      { q: 'How do I get the selected photos into my editor?', a: 'On the album page, export the list to copy the filenames, then filter in Lightroom or the tool you already use.' },
      { q: 'How do I upgrade?', a: 'Get in touch and we will switch your studio account to the new plan. Your albums stay exactly as they are.' },
    ],
  },
  cta: {
    title: 'Send your first album today',
    body: 'Create an account, upload a shoot and share the link in a few minutes.',
    button: 'Create a free account',
  },
  footer: { tagline: 'Select, comment and deliver in a single link.', rights: 'All rights reserved.' },
};

export const COPY: Record<Lang, LandingCopy> = { vi, en };

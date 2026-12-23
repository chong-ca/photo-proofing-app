import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createFakeAdminApi, plan } from '../test/fake-admin-api';
import { renderApp } from '../test/render-app';
import { COPY } from './copy';
import * as sectionScroll from './section-scroll';

const PLANS = [
  plan(1, { code: 'free', name: 'Free', albumsPerMonth: 5, isDefault: true }),
  plan(2, { code: 'studio', name: 'Studio', priceVnd: 399_000, albumsPerMonth: 30 }),
  plan(3, { code: 'pro', name: 'Pro', priceVnd: 799_000 }),
  plan(4, { code: 'old', name: 'Gói cũ', isActive: false }),
];

async function setup(path: string, plans = PLANS) {
  // Khách vào trang giới thiệu chưa đăng nhập gì cả.
  const fake = createFakeAdminApi({ loggedIn: false, plans });
  vi.stubGlobal('fetch', fake.fetchMock);
  const app = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: path === '/en' ? 'Clients pick their photos with a heart' : 'Khách chọn ảnh bằng một lần thả tim' });
  return { fake, ...app };
}

afterEach(() => {
  document.documentElement.lang = 'vi';
});

describe('trang giới thiệu', () => {
  it('/ hiện tiếng Việt, đặt lang và tiêu đề tab', async () => {
    await setup('/');
    expect(screen.getByRole('link', { name: 'Tráp Ảnh' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('heading', { level: 1, name: 'Khách chọn ảnh bằng một lần thả tim' })).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.lang).toBe('vi'));
    expect(document.title).toBe(COPY.vi.pageTitle);
  });

  it('/en hiện tiếng Anh, đặt lang="en"', async () => {
    await setup('/en');
    expect(screen.getByRole('link', { name: 'Tráp Ảnh' })).toHaveAttribute('href', '/en');
    expect(screen.getByRole('heading', { level: 1, name: 'Clients pick their photos with a heart' })).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.lang).toBe('en'));
    expect(document.title).toBe(COPY.en.pageTitle);
  });

  it('đổi ngôn ngữ bằng nút VI/EN và đổi lại', async () => {
    const { router } = await setup('/');
    const switcher = within(screen.getByRole('navigation', { name: 'Ngôn ngữ' }));
    expect(switcher.getByRole('link', { name: 'vi' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(switcher.getByRole('link', { name: 'en' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Clients pick their photos with a heart' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/en');
    await waitFor(() => expect(document.documentElement.lang).toBe('en'));

    fireEvent.click(within(screen.getByRole('navigation', { name: 'Language' })).getByRole('link', { name: 'vi' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Khách chọn ảnh bằng một lần thả tim' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('rời trang giới thiệu: trả lại lang và tiêu đề mặc định', async () => {
    // jsdom không nạp index.html nên phải tự đặt lang gốc như trang thật.
    document.documentElement.lang = 'vi';
    const { router } = await setup('/en');
    await waitFor(() => expect(document.documentElement.lang).toBe('en'));
    await router.navigate('/studio/login');
    await waitFor(() => expect(document.title).toBe('Tráp Ảnh'));
    expect(document.documentElement.lang).toBe('vi');
  });

  it('nút kêu gọi dẫn tới đăng ký và đăng nhập studio', async () => {
    await setup('/');
    expect(screen.getByRole('link', { name: 'Tạo tài khoản studio' })).toHaveAttribute('href', '/studio/register');
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/studio/login');
    expect(screen.getByRole('link', { name: 'Tạo tài khoản miễn phí' })).toHaveAttribute('href', '/studio/register');
  });

  it('chỉ tải video khi bấm xem demo và gỡ trình phát khi đóng', async () => {
    await setup('/');
    const trigger = screen.getByRole('button', { name: COPY.vi.hero.secondaryCta });
    // jsdom chưa hỗ trợ hai phương thức của dialog gốc.
    const player = document.getElementById(trigger.getAttribute('aria-controls')!) as HTMLDialogElement;
    player.showModal = () => { player.open = true; };
    player.close = () => {
      player.open = false;
      player.dispatchEvent(new Event('close'));
    };
    expect(document.querySelector('video')).toBeNull();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: COPY.vi.hero.secondaryCta });
    expect(dialog.querySelector('video')).toHaveAttribute('src', '/demo/trap-anh-60s.mp4');
    fireEvent.click(within(dialog).getByRole('button', { name: COPY.vi.hero.closeVideo }));
    await waitFor(() => expect(document.querySelector('video')).toBeNull());
  });

  it('menu dùng liên kết đến section có thật, kể cả bảng giá tải từ API', async () => {
    const scroll = vi.spyOn(sectionScroll, 'scrollToSection').mockReturnValue(vi.fn());
    const { router } = await setup('/');
    const labels = [
      [COPY.vi.nav.features, 'features'],
      [COPY.vi.nav.how, 'how'],
      [COPY.vi.nav.pricing, 'pricing'],
      [COPY.vi.nav.faq, 'faq'],
    ] as const;
    try {
      for (const [name, id] of labels) {
        const link = await screen.findByRole('link', { name });
        const target = document.getElementById(id);
        expect(link).toHaveAttribute('href', `#${id}`);
        expect(target).toBeInTheDocument();
        fireEvent.click(link);
        expect(scroll).toHaveBeenLastCalledWith(target);
        expect(router.state.location.hash).toBe(`#${id}`);
      }
      expect(scroll).toHaveBeenCalledTimes(labels.length);
    } finally {
      scroll.mockRestore();
    }
  });

  it('bảng giá lấy từ API: chỉ gói đang bật, giá theo đồng', async () => {
    const { fake } = await setup('/');
    const free = within(await screen.findByRole('listitem', { name: 'Free' }));
    expect(free.getByText('Miễn phí')).toBeInTheDocument();
    expect(free.getByText('5 album mỗi tháng')).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: 'Studio' })).getByText(/399\.000 ₫/)).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: 'Pro' })).getByText('Không giới hạn album')).toBeInTheDocument();
    expect(screen.queryByRole('listitem', { name: 'Gói cũ' })).not.toBeInTheDocument();
    // Trang công khai không được chạm vào API quản trị.
    expect(fake.calls.map((c) => c.path)).toEqual(['/api/public/plans']);
  });

  it('bảng giá tiếng Anh: tách nhóm nghìn kiểu Anh, chữ "Free"', async () => {
    await setup('/en');
    expect(within(await screen.findByRole('listitem', { name: 'Free' })).getByText('5 albums per month')).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: 'Studio' })).getByText(/399,000 ₫/)).toBeInTheDocument();
  });

  it('API giá lỗi: ẩn bảng giá, phần còn lại vẫn hiện', async () => {
    const fake = createFakeAdminApi({ loggedIn: false, plans: PLANS });
    fake.failNext('GET /api/public/plans', 500, 'boom');
    vi.stubGlobal('fetch', fake.fetchMock);
    renderApp('/');
    await waitFor(() => expect(fake.callsTo('GET', '/api/public/plans')).toHaveLength(1));
    expect(screen.queryByRole('heading', { name: 'Bảng giá' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bảng giá' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Câu hỏi thường gặp' })).toBeInTheDocument();
  });

  it('chưa có gói nào đang bật: không hiện bảng giá rỗng', async () => {
    const { fake } = await setup('/', [plan(4, { isActive: false })]);
    await waitFor(() => expect(fake.callsTo('GET', '/api/public/plans')).toHaveLength(1));
    expect(screen.queryByRole('heading', { name: 'Bảng giá' })).not.toBeInTheDocument();
  });

  it('demo thả tim: bấm để chọn, bấm lại để bỏ, bộ đếm chạy theo', async () => {
    await setup('/');
    expect(screen.getByRole('status')).toHaveTextContent('Đã chọn 2 ảnh');
    fireEvent.click(screen.getByRole('button', { name: 'Chọn ảnh 2' }));
    expect(screen.getByRole('status')).toHaveTextContent('Đã chọn 3 ảnh');
    const picked = screen.getByRole('button', { name: 'Bỏ chọn ảnh 2' });
    expect(picked).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(picked);
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn ảnh 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn ảnh 4' }));
    expect(screen.getByRole('status')).toHaveTextContent('Đã chọn 0 ảnh');
  });

  it('demo tiếng Anh: số ít và số nhiều đúng ngữ pháp', async () => {
    await setup('/en');
    expect(screen.getByRole('status')).toHaveTextContent('2 photos selected');
    fireEvent.click(screen.getByRole('button', { name: 'Unselect photo 1' }));
    expect(screen.getByRole('status')).toHaveTextContent('1 photo selected');
  });

  it('demo chỉ cho chốt khi có ảnh, khoá lượt chọn và cho chọn lại', async () => {
    const { fake } = await setup('/');
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn ảnh 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn ảnh 4' }));
    expect(screen.getByRole('button', { name: 'Chốt gửi ảnh' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Chọn ảnh 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chốt gửi ảnh' }));
    expect(screen.getByText('Đã chốt 1 ảnh trong album mẫu.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bỏ chọn ảnh 2' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Chọn lại' }));
    expect(screen.getByRole('button', { name: 'Bỏ chọn ảnh 2' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('Đã chọn 1 ảnh');
    await screen.findByRole('heading', { name: 'Bảng giá' });
    expect(fake.calls.map((call) => call.path)).toEqual(['/api/public/plans']);
  });

  it('hỏi đáp: đủ câu hỏi và câu trả lời ở cả hai ngôn ngữ', async () => {
    const { unmount } = await setup('/');
    for (const item of COPY.vi.faq.items) {
      expect(screen.getByText(item.q)).toBeInTheDocument();
      expect(screen.getByText(item.a)).toBeInTheDocument();
    }
    unmount();
    await setup('/en');
    for (const item of COPY.en.faq.items) expect(screen.getByText(item.q)).toBeInTheDocument();
  });
});

describe('nội dung hai ngôn ngữ', () => {
  it('số mục ở mỗi phần bằng nhau, không bản nào thiếu', () => {
    expect(COPY.en.features.items).toHaveLength(COPY.vi.features.items.length);
    expect(COPY.en.how.steps).toHaveLength(COPY.vi.how.steps.length);
    expect(COPY.en.faq.items).toHaveLength(COPY.vi.faq.items.length);
    expect(COPY.en.compare.oldItems).toHaveLength(COPY.vi.compare.oldItems.length);
    expect(COPY.en.compare.newItems).toHaveLength(COPY.vi.compare.newItems.length);
    expect(COPY.en.pricing.included).toHaveLength(COPY.vi.pricing.included.length);
  });
});

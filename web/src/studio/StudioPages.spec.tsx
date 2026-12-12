import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_TAG_PRESETS } from '@trap-anh/shared';
import type { Comment } from '@trap-anh/shared';
import { album, createFakeStudioApi, PASSWORD, studioPhoto } from '../test/fake-studio-api';
import { renderApp } from '../test/render-app';

function setup(opts: Parameters<typeof createFakeStudioApi>[0] = {}, path = '/studio') {
  const fake = createFakeStudioApi(opts);
  vi.stubGlobal('fetch', fake.fetchMock);
  const app = renderApp(path);
  return { fake, ...app };
}

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function confirmIn(title: RegExp, button: string) {
  const dialog = await screen.findByRole('dialog', { name: title });
  fireEvent.click(within(dialog).getByRole('button', { name: button }));
}

const writeText = vi.fn(() => Promise.resolve());

beforeEach(() => {
  writeText.mockClear();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

describe('đăng nhập', () => {
  it('chưa đăng nhập mở trang album: chuyển sang đăng nhập rồi quay lại đúng trang', async () => {
    const { router } = setup({ loggedIn: false, albums: [album('a1', { title: 'Cưới Mai & Nam' })] }, '/studio/albums/a1');
    expect(await screen.findByRole('heading', { name: 'Đăng nhập studio' })).toBeInTheDocument();
    type('Email', 'owner@studio.vn');
    type('Mật khẩu', PASSWORD);
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('heading', { name: /Cưới Mai & Nam/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/studio/albums/a1');
  });

  it('sai mật khẩu: báo lỗi, vẫn ở trang đăng nhập', async () => {
    setup({ loggedIn: false });
    await screen.findByRole('heading', { name: 'Đăng nhập studio' });
    type('Email', 'owner@studio.vn');
    type('Mật khẩu', 'sai-roi');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email hoặc mật khẩu không đúng');
  });

  it('đăng ký thiếu thông tin: báo lỗi từng ô, không gọi server', async () => {
    const { fake } = setup({ loggedIn: false }, '/studio/register');
    await screen.findByRole('heading', { name: 'Tạo tài khoản studio' });
    type('Email', 'khong-phai-email');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    expect(await screen.findByText('Cần nhập tên studio')).toBeInTheDocument();
    expect(fake.callsTo('POST', '/api/auth/register')).toHaveLength(0);
  });

  it('chỉ đăng xuất sau khi xác nhận và chặn truy cập lại Studio', async () => {
    const { fake, router } = setup({ albums: [] });
    const signOut = await screen.findByRole('button', { name: 'Đăng xuất' });
    expect(signOut).not.toHaveTextContent('Đăng xuất');
    fireEvent.click(signOut);
    await confirmIn(/Đăng xuất khỏi Studio/, 'Huỷ');
    expect(fake.callsTo('POST', '/api/auth/logout')).toHaveLength(0);
    expect(router.state.location.pathname).toBe('/studio');
    fireEvent.click(signOut);
    await confirmIn(/Đăng xuất khỏi Studio/, 'Đăng xuất');
    expect(await screen.findByRole('heading', { name: 'Đăng nhập studio' })).toBeInTheDocument();
    await router.navigate('/studio');
    await waitFor(() => expect(router.state.location.pathname).toBe('/studio/login'));
    expect(await screen.findByRole('heading', { name: 'Đăng nhập studio' })).toBeInTheDocument();
  });
});

describe('danh sách album', () => {
  const threeAlbums = [
    album('a1', { title: 'Cưới Mai & Nam', status: 'SELECTING', code: 'DH-01' }),
    album('a2', { title: 'Kỷ yếu 12A1', status: 'SUBMITTED', code: 'KY-02' }),
    album('a3', { title: 'Cưới Lan & Hùng', status: 'SUBMITTED', code: 'DH-03' }),
  ];
  const rowTitles = () =>
    within(screen.getByRole('list', { name: 'Danh sách album' }))
      .getAllByRole('link')
      .map((l) => within(l).getByText(/Cưới|Kỷ yếu/).textContent);

  it('đánh dấu mục Album ở danh sách, trang tạo và trang chi tiết', async () => {
    setup({ albums: threeAlbums });
    const nav = within(await screen.findByRole('navigation', { name: 'Điều hướng Studio' }));
    const albumLink = () => nav.getByRole('link', { name: 'Album' });
    expect(albumLink()).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByRole('link', { name: 'Tạo album' }));
    await waitFor(() => expect(albumLink()).toHaveAttribute('aria-current', 'location'));

    fireEvent.click(albumLink());
    fireEvent.click(await screen.findByRole('link', { name: /Cưới Mai & Nam/ }));
    await waitFor(() => expect(albumLink()).toHaveAttribute('aria-current', 'location'));

    fireEvent.click(nav.getByRole('link', { name: 'Cài đặt' }));
    await waitFor(() => expect(nav.getByRole('link', { name: 'Cài đặt' })).toHaveAttribute('aria-current', 'page'));
    expect(albumLink()).not.toHaveAttribute('aria-current');
    fireEvent.click(screen.getByRole('link', { name: 'Logo Studio, mở trang Album' }));
    await waitFor(() => expect(albumLink()).toHaveAttribute('aria-current', 'page'));
  });

  it('mỗi album một dòng, tab trạng thái có số đếm, tab nằm trên URL', async () => {
    const { router } = setup({ albums: threeAlbums });
    expect(await screen.findByRole('tab', { name: 'Tất cả 3' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Khách đã chốt 2' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Đang chọn 1' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Nháp 0' })).toBeInTheDocument();
    expect(rowTitles()).toEqual(['Cưới Mai & Nam', 'Kỷ yếu 12A1', 'Cưới Lan & Hùng']);

    fireEvent.click(screen.getByRole('tab', { name: 'Khách đã chốt 2' }));
    expect(rowTitles()).toEqual(['Kỷ yếu 12A1', 'Cưới Lan & Hùng']);
    expect(router.state.location.search).toBe('?status=SUBMITTED');

    fireEvent.click(screen.getByRole('tab', { name: 'Tất cả 3' }));
    expect(router.state.location.search).toBe('');
  });

  it('tìm theo tên hoặc mã: lọc dòng và cập nhật số đếm trên tab', async () => {
    setup({ albums: threeAlbums });
    await screen.findByRole('tab', { name: 'Tất cả 3' });
    fireEvent.change(screen.getByLabelText('Tìm album'), { target: { value: 'dh-0' } });
    expect(rowTitles()).toEqual(['Cưới Mai & Nam', 'Cưới Lan & Hùng']);
    expect(screen.getByRole('tab', { name: 'Tất cả 2' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Khách đã chốt 1' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Tìm album'), { target: { value: 'không có' } });
    expect(screen.getByText('Không có album nào khớp tìm kiếm.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Danh sách album' })).not.toBeInTheDocument();
  });

  it('quay về danh sách từ chi tiết vẫn giữ bộ lọc sau khi đổi tab chi tiết', async () => {
    const { router } = setup({ albums: threeAlbums }, '/studio?status=SUBMITTED');
    fireEvent.click(await screen.findByRole('link', { name: /Kỷ yếu 12A1/ }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Cài đặt' }));
    expect(router.state.location.search).toBe('?tab=settings');

    fireEvent.click(screen.getByRole('link', { name: 'Danh sách album' }));
    expect(await screen.findByRole('tab', { name: 'Khách đã chốt 2' })).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('?status=SUBMITTED');
    expect(rowTitles()).toEqual(['Kỷ yếu 12A1', 'Cưới Lan & Hùng']);
  });

  it('tab không có album: báo trống, vẫn giữ các tab', async () => {
    setup({ albums: threeAlbums }, '/studio?status=DRAFT');
    expect(await screen.findByRole('tab', { name: 'Nháp 0' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Chưa có album nào ở trạng thái này.')).toBeInTheDocument();
  });

  it('status lạ trên URL: về tab Tất cả', async () => {
    setup({ albums: threeAlbums }, '/studio?status=KHONG_CO');
    expect(await screen.findByRole('tab', { name: 'Tất cả 3' })).toHaveAttribute('aria-selected', 'true');
    expect(rowTitles()).toHaveLength(3);
  });

  it('dòng album: ảnh bìa, khoá tay, số chọn trên gói; bấm vào mở chi tiết', async () => {
    const { router } = setup({
      albums: [
        album('a1', { title: 'Cưới Mai & Nam', status: 'SELECTING', lockedAt: '2026-12-01T00:00:00.000Z', coverUrl: '/cover/a1.jpg', quota: 30 }),
        album('a2', { title: 'Kỷ yếu 12A1', status: 'SUBMITTED', lockedAt: '2026-12-01T00:00:00.000Z' }),
      ],
    });
    const row = await screen.findByRole('link', { name: /Cưới Mai & Nam/ });
    expect(within(row).getByText('Đang khoá')).toBeInTheDocument();
    expect(within(row).getByText('/30')).toBeInTheDocument();
    expect(row.querySelector('img')).toHaveAttribute('src', '/cover/a1.jpg');
    // Khách đã chốt cũng có lockedAt nhưng không phải studio khoá tay.
    expect(within(screen.getByRole('link', { name: /Kỷ yếu 12A1/ })).queryByText('Đang khoá')).not.toBeInTheDocument();

    fireEvent.click(row);
    await waitFor(() => expect(router.state.location.pathname).toBe('/studio/albums/a1'));
  });

  it('album quá hạn chọn được đánh dấu', async () => {
    setup({ albums: [album('a1', { status: 'SELECTING', selectionDeadline: '2020-01-01T00:00:00.000Z' })] });
    expect(await screen.findByText('Quá hạn chọn')).toBeInTheDocument();
    expect(screen.getByText(/Quá hạn chọn \d/)).toBeInTheDocument();
  });

  it('chưa có album: mời tạo album đầu tiên', async () => {
    setup({ albums: [] });
    expect(await screen.findByRole('link', { name: 'Tạo album đầu tiên' })).toBeInTheDocument();
  });
});

/** Form tạo album chỉ hiện sau khi tải xong giá trị điền sẵn. */
async function openNewAlbumForm() {
  const modal = await screen.findByRole('dialog', { name: 'Tạo album' });
  await within(modal).findByLabelText(/^Mã album/);
  return modal;
}

describe('tạo album', () => {
  it('mở trên danh sách và giữ bộ lọc, tìm kiếm khi đóng hộp thoại', async () => {
    const { router } = setup({ albums: [album('a1', { status: 'SELECTING', title: 'Album kỷ niệm' })] }, '/studio?status=SELECTING');
    const search = await screen.findByRole('searchbox', { name: 'Tìm album' });
    fireEvent.change(search, { target: { value: 'kỷ niệm' } });
    const trigger = screen.getByRole('link', { name: 'Tạo album' });
    fireEvent.click(trigger);

    const modal = await openNewAlbumForm();
    expect(screen.getByRole('main')).toHaveAttribute('inert');
    expect(within(modal).getByLabelText(/^Tên album/)).toHaveFocus();
    fireEvent.click(within(modal).getByRole('button', { name: 'Chọn gói chụp' }));
    await screen.findByRole('dialog', { name: 'Chọn gói chụp' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Chọn gói chụp' })).not.toBeInTheDocument();
    expect(modal).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Hủy' }));

    await waitFor(() => expect(modal).not.toBeInTheDocument());
    expect(router.state.location).toMatchObject({ pathname: '/studio', search: '?status=SELECTING' });
    expect(search).toHaveValue('kỷ niệm');
    expect(trigger).toHaveFocus();
  });

  it('thiếu tên và PIN sai định dạng: báo lỗi, không gọi server', async () => {
    const { fake } = setup({ albums: [] }, '/studio/albums/new');
    await openNewAlbumForm();
    type(/^Mã album/, 'DH-01');
    type(/^PIN/, '12');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo album' }));
    expect(await screen.findByText('Cần nhập tên album')).toBeInTheDocument();
    expect(screen.getByText('PIN gồm 4 đến 6 chữ số')).toBeInTheDocument();
    expect(fake.callsTo('POST', '/api/albums')).toHaveLength(0);
  });

  it('hợp lệ: tạo xong chuyển sang tab Upload của album mới', async () => {
    const { fake, router } = setup({ albums: [] }, '/studio/albums/new');
    await openNewAlbumForm();
    type(/^Mã album/, 'DH-01');
    type(/^Tên album/, 'Cưới Mai & Nam');
    type(/^Số ảnh được chọn/, '30');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo album' }));
    expect(await screen.findByRole('tab', { name: 'Upload', selected: true })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?tab=upload');
    expect(fake.callsTo('POST', '/api/albums')[0]?.body).toMatchObject({ code: 'DH-01', title: 'Cưới Mai & Nam', quota: 30, pin: null });
  });

  it('mã album trùng: hiện lỗi server, ở lại form', async () => {
    setup({ albums: [album('a1', { code: 'DH-01' })] }, '/studio/albums/new');
    await openNewAlbumForm();
    type(/^Mã album/, 'DH-01');
    type(/^Tên album/, 'Trùng mã');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo album' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Mã album đã tồn tại');
  });
});

describe('tạo album: giá trị điền sẵn', () => {
  it('tự áp dụng gói đầu tiên, báo gói tuỳ chỉnh khi đổi số ảnh và cho phép chọn lại gói', async () => {
    const { fake, router } = setup({
      albums: [album('a1', { quota: 12, allowDownload: false })],
      packages: [
        { id: '00000000-0000-4000-8000-000000000001', name: 'Gói cơ bản', color: '#daf3e7', quota: 30, selectionDays: 7, gatePhotoCount: 2, tablePhotoCount: 0, welcomeMessage: null, folderNames: [] },
        { id: '00000000-0000-4000-8000-000000000002', name: 'Gói nâng cao', color: '#eee5fb', quota: 60, selectionDays: 14, gatePhotoCount: 1, tablePhotoCount: 3, welcomeMessage: null, folderNames: [] },
      ],
    }, '/studio/albums/new');
    await openNewAlbumForm();
    const packageStatus = screen.getByRole('status', { name: 'Gói chụp đang áp dụng' });
    expect(packageStatus).toHaveTextContent('Gói cơ bản');
    expect(within(packageStatus).getByTitle('Gói cơ bản')).toHaveStyle({ backgroundColor: '#daf3e7' });
    expect(screen.getByLabelText(/^Số ảnh được chọn/)).toHaveValue(30);
    expect(screen.getByLabelText('Số lượng ảnh cổng')).toHaveValue(2);
    expect(screen.getByLabelText('Số lượng ảnh để bàn')).toHaveValue(0);
    expect(screen.getByText('30 ảnh · 7 ngày chọn · 2 ảnh cổng · 0 ảnh để bàn')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hạn chọn ảnh' })).not.toHaveTextContent('Không giới hạn');
    expect(screen.getByLabelText('Cho khách tải ảnh về')).not.toBeChecked();

    type(/^Số ảnh được chọn/, '35');
    expect(packageStatus).toHaveTextContent('Gói tuỳ chỉnh');
    type(/^Số ảnh được chọn/, '30');
    expect(packageStatus).toHaveTextContent('Gói cơ bản');

    fireEvent.click(screen.getByRole('button', { name: 'Chọn gói chụp' }));
    const picker = within(screen.getByRole('dialog', { name: 'Chọn gói chụp' }));
    expect(picker.getByText('60 ảnh · 14 ngày chọn')).toBeInTheDocument();
    expect(picker.getByText('1 ảnh cổng · 3 ảnh để bàn')).toBeInTheDocument();
    fireEvent.click(picker.getByRole('button', { name: 'Dùng gói Gói nâng cao' }));
    expect(packageStatus).toHaveTextContent('Gói nâng cao');
    expect(screen.getByLabelText(/^Số ảnh được chọn/)).toHaveValue(60);
    expect(screen.getByLabelText('Số lượng ảnh cổng')).toHaveValue(1);
    expect(screen.getByLabelText('Số lượng ảnh để bàn')).toHaveValue(3);

    type(/^Số ảnh được chọn/, '65');
    type('Số lượng ảnh để bàn', '5');
    expect(screen.getByText('65 ảnh · 14 ngày chọn · 1 ảnh cổng · 5 ảnh để bàn')).toBeInTheDocument();
    type(/^Tên album/, 'Album theo gói');
    expect(packageStatus).toHaveTextContent('Gói tuỳ chỉnh · Gói nâng cao');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo album' }));
    await screen.findByRole('tab', { name: 'Upload', selected: true });
    expect(fake.callsTo('POST', '/api/albums')[0]?.body).toMatchObject({
      quota: 65, selectionDays: 14, gatePhotoCount: 1, tablePhotoCount: 5,
      allowDownload: false, albumTemplateId: '00000000-0000-4000-8000-000000000002',
    });
    await router.navigate('/studio');
    expect(await screen.findByTitle('Gói nâng cao · Tuỳ chỉnh')).toHaveStyle({ backgroundColor: '#eee5fb' });
  });

  it('dùng thiết lập album mới nhất, tính lại các hạn và giữ tên, PIN riêng cho album mới', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T03:00:00Z'));
    try {
      const latest = album('a2', {
        title: 'Album khách cũ', code: 'MA-CU', hasPin: true, pin: '1234', quota: 24, allowDownload: false,
        createdAt: '2026-10-01T20:00:00.000Z',
        selectionDeadline: '2026-10-09T16:59:59.999Z',
        storageExpiresAt: '2026-11-01T16:59:59.999Z',
      });
      const { fake } = setup({ albums: [album('a1', { createdAt: '2026-09-01T00:00:00.000Z' }), latest] }, '/studio/albums/new');
      await openNewAlbumForm();
      expect(screen.getByLabelText(/^Mã album/)).toHaveValue('261205-001');
      expect(screen.getByLabelText(/^Tên album/)).toHaveValue('');
      expect(screen.getByLabelText(/^PIN/)).toHaveValue('');
      expect(screen.getByLabelText(/^Số ảnh được chọn/)).toHaveValue(24);
      expect(screen.getByLabelText('Số lượng ảnh cổng')).toHaveValue(0);
      expect(screen.getByLabelText('Số lượng ảnh để bàn')).toHaveValue(0);
      expect(screen.getByRole('status', { name: 'Gói chụp đang áp dụng' })).toHaveTextContent('Chưa áp dụng gói chụp');
      expect(screen.getByLabelText('Cho khách tải ảnh về')).not.toBeChecked();
      expect(screen.getByRole('button', { name: 'Hạn chọn ảnh' })).toHaveTextContent('12/12/2026');
      expect(screen.getByRole('button', { name: 'Hạn lưu trữ' })).toHaveTextContent('04/01/2027');

      type(/^Tên album/, 'Album khách mới');
      type(/^Số ảnh được chọn/, '30');
      fireEvent.click(screen.getByRole('button', { name: 'Tạo album' }));
      await screen.findByRole('tab', { name: 'Upload', selected: true });
      expect(fake.callsTo('POST', '/api/albums')[0]?.body).toMatchObject({
        code: '261205-001', title: 'Album khách mới', quota: 30, pin: null, allowDownload: false,
        selectionDeadline: '2026-12-12T16:59:59.999Z', storageExpiresAt: '2027-01-04T16:59:59.999Z',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('điền sẵn mã gợi ý từ server và hạn lưu trữ 6 tháng; sửa mã được', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T03:00:00Z'));
    try {
      const { fake } = setup({ albums: [] }, '/studio/albums/new');
      await openNewAlbumForm();
      expect(screen.getByLabelText(/^Mã album/)).toHaveValue('261205-001');
      expect(screen.getByRole('button', { name: 'Hạn lưu trữ' })).toHaveTextContent('05/06/2027');
      expect(screen.getByRole('button', { name: 'Hạn chọn ảnh' })).toHaveTextContent('Không giới hạn');

      type(/^Mã album/, 'CUOI-MAI');
      type(/^Tên album/, 'Cưới Mai');
      fireEvent.click(screen.getByRole('button', { name: 'Tạo album' }));
      await screen.findByRole('tab', { name: 'Upload', selected: true });
      expect(fake.callsTo('POST', '/api/albums')[0]?.body).toMatchObject({
        code: 'CUOI-MAI',
        selectionDeadline: null,
        storageExpiresAt: '2027-06-05T16:59:59.999Z',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('không lấy được mã gợi ý: form vẫn mở với ô mã trống', async () => {
    const fake = createFakeStudioApi({ albums: [] });
    fake.failNext('GET /api/albums/next-code', 500, 'Lỗi máy chủ');
    vi.stubGlobal('fetch', fake.fetchMock);
    renderApp('/studio/albums/new');
    await openNewAlbumForm();
    expect(screen.getByLabelText(/^Mã album/)).toHaveValue('');
  });

  it('chọn hạn chọn ảnh bằng lịch: lưu hết ngày theo giờ VN; bỏ hạn lưu trữ được', async () => {
    const { fake } = setup({ albums: [] }, '/studio/albums/new');
    await openNewAlbumForm();
    type(/^Tên album/, 'Có hạn');

    fireEvent.click(screen.getByRole('button', { name: 'Hạn chọn ảnh' }));
    const picker = screen.getByRole('dialog', { name: 'Chọn hạn chọn ảnh' });
    const now = new Date();
    const nextYear = now.getFullYear() + 1;
    fireEvent.click(within(picker).getByRole('combobox', { name: 'Năm' }));
    fireEvent.click(within(picker).getByRole('option', { name: String(nextYear) }));
    const month = within(picker).getByRole('combobox', { name: 'Tháng' });
    fireEvent.keyDown(month, { key: 'Home' });
    expect(month).toHaveAttribute('aria-activedescendant', within(picker).getByRole('option', { name: /^Tháng 1$/ }).id);
    fireEvent.keyDown(month, { key: 'Enter' });
    expect(month).toHaveTextContent(/^Tháng 1$/);
    fireEvent.click(within(picker).getByRole('button', { name: `Ngày 20 tháng 1 năm ${nextYear}` }));
    expect(screen.queryByRole('dialog', { name: 'Chọn hạn chọn ảnh' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hạn chọn ảnh' })).toHaveTextContent(`20/01/${nextYear}`);

    fireEvent.click(screen.getByRole('button', { name: 'Hạn lưu trữ' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Chọn hạn lưu trữ' })).getByRole('button', { name: 'Bỏ hạn' }));
    expect(screen.getByRole('button', { name: 'Hạn lưu trữ' })).toHaveTextContent('Không hết hạn');

    fireEvent.click(screen.getByRole('button', { name: 'Tạo album' }));
    await screen.findByRole('tab', { name: 'Upload', selected: true });
    expect(fake.callsTo('POST', '/api/albums')[0]?.body).toMatchObject({
      selectionDeadline: `${nextYear}-01-20T16:59:59.999Z`,
      storageExpiresAt: null,
    });
  });

  it('lịch: ngày đã qua không chọn được; Esc đóng lần lượt dropdown và lịch', async () => {
    setup({ albums: [] }, '/studio/albums/new');
    await openNewAlbumForm();
    fireEvent.click(screen.getByRole('button', { name: 'Hạn chọn ảnh' }));
    const picker = screen.getByRole('dialog', { name: 'Chọn hạn chọn ảnh' });
    fireEvent.click(within(picker).getByRole('button', { name: 'Tháng trước' }));
    const pastDays = within(picker).getAllByRole('button', { name: /^Ngày / });
    expect(pastDays.every((b) => b.hasAttribute('disabled'))).toBe(true);
    const month = within(picker).getByRole('combobox', { name: 'Tháng' });
    fireEvent.keyDown(month, { key: 'ArrowDown' });
    expect(within(picker).getByRole('listbox', { name: 'Tháng' })).toBeInTheDocument();
    fireEvent.keyDown(month, { key: 'Escape' });
    expect(within(picker).queryByRole('listbox')).not.toBeInTheDocument();
    expect(month).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Chọn hạn chọn ảnh' })).not.toBeInTheDocument();
  });

  it('hạn lưu trữ trước hạn chọn: báo lỗi dưới ô, không gọi server', async () => {
    const { fake } = setup({ albums: [] }, '/studio/albums/new');
    await openNewAlbumForm();
    type(/^Tên album/, 'Sai thứ tự');
    const nextYear = new Date().getFullYear() + 1;
    fireEvent.click(screen.getByRole('button', { name: 'Hạn chọn ảnh' }));
    let picker = screen.getByRole('dialog', { name: 'Chọn hạn chọn ảnh' });
    fireEvent.click(within(picker).getByRole('combobox', { name: 'Năm' }));
    fireEvent.click(within(picker).getByRole('option', { name: String(nextYear + 1) }));
    fireEvent.click(within(picker).getByRole('combobox', { name: 'Tháng' }));
    fireEvent.click(within(picker).getByRole('option', { name: /^Tháng 1$/ }));
    fireEvent.click(within(picker).getByRole('button', { name: `Ngày 1 tháng 1 năm ${nextYear + 1}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Hạn lưu trữ' }));
    picker = screen.getByRole('dialog', { name: 'Chọn hạn lưu trữ' });
    expect(picker).toBeInTheDocument();
    fireEvent.click(within(picker).getByRole('button', { name: 'Hôm nay' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạo album' }));
    expect(await screen.findByText('Hạn lưu trữ phải sau hạn chọn ảnh')).toBeInTheDocument();
    expect(fake.callsTo('POST', '/api/albums')).toHaveLength(0);
  });
});

describe('cài đặt album: gói chụp', () => {
  it('đọc và lưu số lượng ảnh cổng, ảnh để bàn của album đã tạo', async () => {
    const { fake, router } = setup({ albums: [album('a1', { quota: 35, gatePhotoCount: 1, tablePhotoCount: 5 })] }, '/studio/albums/a1?tab=settings');
    const gate = await screen.findByLabelText('Số lượng ảnh cổng');
    const table = screen.getByLabelText('Số lượng ảnh để bàn');
    expect(gate).toHaveValue(1);
    expect(table).toHaveValue(5);

    fireEvent.change(gate, { target: { value: '0' } });
    fireEvent.change(table, { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await screen.findByText('Đã lưu cài đặt album');
    expect(fake.callsTo('PATCH', '/api/albums/a1')[0]?.body).toMatchObject({ gatePhotoCount: 0, tablePhotoCount: 7 });

    await router.navigate('/studio');
    await router.navigate('/studio/albums/a1?tab=settings');
    expect(await screen.findByLabelText('Số lượng ảnh cổng')).toHaveValue(0);
    expect(screen.getByLabelText('Số lượng ảnh để bàn')).toHaveValue(7);
    expect(screen.getByLabelText(/^Số ảnh được chọn/)).toHaveValue(35);
  });

  it('gắn gói cho album cũ, giữ số ảnh hiện tại và chỉ hiện badge ở danh sách album', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const { fake, router } = setup({
      albums: [album('a1', { quota: 35 })],
      packages: [{ id, name: 'Gói kỷ niệm', color: '#dceffc', quota: 30, selectionDays: null, gatePhotoCount: 0, tablePhotoCount: 0, welcomeMessage: null, folderNames: [] }],
    }, '/studio/albums/a1');

    fireEvent.click(await screen.findByRole('button', { name: 'Gắn gói chụp' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Chọn gói chụp' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Dùng gói Gói kỷ niệm' }));
    expect(screen.getByRole('status', { name: 'Gói chụp đang áp dụng' })).toHaveTextContent('Gói tuỳ chỉnh · Gói kỷ niệm');
    expect(screen.getByLabelText(/^Số ảnh được chọn/)).toHaveValue(35);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await screen.findByText('Đã lưu cài đặt album');
    expect(screen.queryByTitle('Gói kỷ niệm · Tuỳ chỉnh')).not.toBeInTheDocument();
    expect(fake.callsTo('PATCH', '/api/albums/a1')[0]?.body).toMatchObject({ albumTemplateId: id });
    await router.navigate('/studio');
    expect(await screen.findByTitle('Gói kỷ niệm · Tuỳ chỉnh')).toHaveStyle({ backgroundColor: '#dceffc' });
  });
});

describe('cài đặt album: PIN', () => {
  it('PIN che mặc định; bấm mắt để hiện, copy được', async () => {
    setup({ albums: [album('a1', { hasPin: true, pin: '024680' })] }, '/studio/albums/a1?tab=settings');
    expect(await screen.findByText('••••••')).toBeInTheDocument();
    expect(screen.queryByText('024680')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hiện PIN' }));
    expect(screen.getByText('024680')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ẩn PIN' }));
    expect(screen.queryByText('024680')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copy PIN' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('024680'));
  });

  it('album cũ chỉ có hash: nhắc đổi PIN để xem được', async () => {
    setup({ albums: [album('a1', { hasPin: true, pin: null })] }, '/studio/albums/a1?tab=settings');
    expect(await screen.findByText(/PIN đặt trước đây chưa được lưu/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hiện PIN' })).not.toBeInTheDocument();
  });

  it('album không có PIN: không hiện khối PIN hiện tại', async () => {
    setup({ albums: [album('a1')] }, '/studio/albums/a1?tab=settings');
    await screen.findByText('Không đặt PIN');
    expect(screen.queryByText('PIN hiện tại:')).not.toBeInTheDocument();
  });
});

describe('chi tiết album: khoá thủ công', () => {
  it('album đang chọn: khoá qua hộp xác nhận, hiện nhãn Đang khoá; mở khoá thì về như cũ', async () => {
    const { fake } = setup({ albums: [album('a1', { status: 'SELECTING', photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Khoá album' }));
    await confirmIn(/^Khoá album\?/, 'Khoá album');
    expect(await screen.findByText('Đang khoá')).toBeInTheDocument();
    expect(fake.callsTo('POST', '/api/albums/a1/lock')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Mở khoá' }));
    await confirmIn(/^Mở khoá album\?/, 'Mở khoá');
    expect(await screen.findByRole('button', { name: 'Khoá album' })).toBeInTheDocument();
    expect(screen.queryByText('Đang khoá')).not.toBeInTheDocument();
    expect(fake.state.albums.get('a1')?.status).toBe('SELECTING');
  });

  it('huỷ hộp xác nhận thì không gọi server', async () => {
    const { fake } = setup({ albums: [album('a1', { status: 'SENT', photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Khoá album' }));
    await confirmIn(/^Khoá album\?/, 'Huỷ');
    expect(fake.callsTo('POST', '/api/albums/a1/lock')).toHaveLength(0);
  });

  it('server từ chối khoá (khách vừa chốt): báo lỗi', async () => {
    const { fake } = setup({ albums: [album('a1', { status: 'SELECTING', photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    fake.failNext('POST /api/albums/a1/lock', 409, 'Chỉ khoá được album đang gửi khách chọn');
    fireEvent.click(await screen.findByRole('button', { name: 'Khoá album' }));
    await confirmIn(/^Khoá album\?/, 'Khoá album');
    expect(await screen.findByText('Chỉ khoá được album đang gửi khách chọn')).toBeInTheDocument();
  });

  it.each(['DRAFT', 'SUBMITTED', 'EDITING', 'DELIVERED'] as const)('album %s không có nút Khoá', async (status) => {
    setup({ albums: [album('a1', { status, photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    await screen.findByRole('heading', { name: /Album a1/ });
    expect(screen.queryByRole('button', { name: 'Khoá album' })).not.toBeInTheDocument();
  });
});

const picked = (n: number, over = {}) => studioPhoto(n, { pickedBy: ['c1'], ...over });

describe('chi tiết album: chuyển trạng thái', () => {
  it('DRAFT chưa có ảnh: nút Gửi bị khoá, mở thẳng tab Upload', async () => {
    setup({ albums: [album('a1')] }, '/studio/albums/a1');
    expect(await screen.findByRole('button', { name: 'Gửi cho khách' })).toBeDisabled();
    expect(screen.getByRole('tab', { name: 'Upload', selected: true })).toBeInTheDocument();
  });

  it('DRAFT có ảnh: gửi qua hộp xác nhận, huỷ thì không gọi server', async () => {
    const { fake } = setup({ albums: [album('a1', { photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Gửi cho khách' }));
    await confirmIn(/Gửi album cho khách/, 'Huỷ');
    expect(fake.callsTo('POST', '/api/albums/a1/send')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Gửi cho khách' }));
    await confirmIn(/Gửi album cho khách/, 'Gửi cho khách');
    expect(await screen.findByText('Đã gửi album. Copy link gửi cho khách nhé.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy link khách' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gửi cho khách' })).not.toBeInTheDocument();
  });

  it('SUBMITTED: có Bắt đầu chỉnh sửa và Mở lại; chuyển sang EDITING thì còn nút Đánh dấu đã giao', async () => {
    setup({ albums: [album('a1', { status: 'SUBMITTED', photos: [picked(1)] })] }, '/studio/albums/a1');
    expect(await screen.findByRole('button', { name: 'Mở lại cho khách chọn' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu chỉnh sửa' }));
    await confirmIn(/Chuyển sang khâu chỉnh sửa/, 'Bắt đầu chỉnh sửa');
    expect(await screen.findByRole('button', { name: 'Đánh dấu đã giao' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mở lại cho khách chọn' })).not.toBeInTheDocument();
  });

  it('giao khi chưa có bản sửa: server từ chối, báo lỗi, trạng thái giữ nguyên', async () => {
    setup({ albums: [album('a1', { status: 'EDITING', photos: [picked(1)] })] }, '/studio/albums/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Đánh dấu đã giao' }));
    await confirmIn(/Giao ảnh chỉnh sửa/, 'Đánh dấu đã giao');
    expect(await screen.findByText('Chưa có ảnh chỉnh sửa nào để giao')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đánh dấu đã giao' })).toBeInTheDocument();
  });

  it('album có PIN: copy link nhắc gửi kèm PIN', async () => {
    setup({ albums: [album('a1', { status: 'SENT', hasPin: true, photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Copy link khách (có PIN)' }));
    expect(await screen.findByText('Đã copy link. Nhớ gửi kèm mã PIN cho khách.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/a/tok-a1`);
  });

  it('album không tồn tại: báo không tìm thấy', async () => {
    setup({ albums: [] }, '/studio/albums/khong-co');
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy album' })).toBeInTheDocument();
  });

  it('xoá album: xác nhận rồi về danh sách', async () => {
    const { fake, router } = setup({ albums: [album('a1', { photos: [studioPhoto(1)] })] }, '/studio/albums/a1?tab=settings');
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá album' }));
    await confirmIn(/Xoá album/, 'Xoá vĩnh viễn');
    await waitFor(() => expect(router.state.location.pathname).toBe('/studio'));
    expect(fake.state.albums.has('a1')).toBe(false);
  });
});

describe('chi tiết album: lọc ảnh', () => {
  it('sắp xếp ảnh đã lọc và chuyển ảnh theo đúng thứ tự trong khung xem', async () => {
    setup({ albums: [album('a1', { photos: [
      picked(1, { takenAt: '2026-12-01T10:00:00Z' }),
      studioPhoto(2),
      picked(3, { takenAt: '2026-12-03T10:00:00Z' }),
    ] })] }, '/studio/albums/a1');

    const sort = await screen.findByRole('combobox', { name: 'Sắp xếp' });
    expect(sort).toHaveTextContent('Tên A–Z');
    fireEvent.click(screen.getByRole('button', { name: /^Khách chọn/ }));
    fireEvent.click(sort);
    fireEvent.click(screen.getByRole('option', { name: 'Mới nhất' }));
    const tiles = screen.getAllByRole('button', { name: /^Xem ảnh/ });
    expect(tiles.map((tile) => tile.getAttribute('aria-label'))).toEqual([
      'Xem ảnh IMG_0003.jpg',
      'Xem ảnh IMG_0001.jpg',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh IMG_0003.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0003.jpg' });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Ảnh sau' }));
    expect(await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' })).toBeInTheDocument();
  });

  it('lọc ảnh khách chọn mà chưa có bản sửa', async () => {
    const edited = { id: 'e1', fileName: 'IMG_0002.jpg', thumbUrl: '/e/t', previewUrl: '/e/p' };
    setup(
      { albums: [album('a1', { status: 'EDITING', photos: [picked(1), picked(2, { edited }), studioPhoto(3)] })] },
      '/studio/albums/a1',
    );
    await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' });
    fireEvent.click(screen.getByRole('button', { name: /Chờ sửa/ }));
    const tiles = screen.getAllByRole('button', { name: /^Xem ảnh/ });
    expect(tiles.map((b) => b.getAttribute('aria-label'))).toEqual(['Xem ảnh IMG_0001.jpg']);
    fireEvent.click(screen.getByRole('button', { name: /Đã sửa/ }));
    expect(screen.getAllByRole('button', { name: /^Xem ảnh/ }).map((b) => b.getAttribute('aria-label'))).toEqual(['Xem ảnh IMG_0002.jpg']);
  });
});

describe('xem ảnh trong studio', () => {
  const guestComment: Comment = {
    id: 'g1',
    photoId: studioPhoto(1).id,
    author: { kind: 'chooser', id: 'c1', name: 'Cô dâu' },
    body: 'Làm mịn da giúp em',
    tags: [],
    drawing: null,
    createdAt: '2026-12-02T03:00:00.000Z',
    mine: false,
  };

  async function openViewer(fileName = 'IMG_0001.jpg') {
    fireEvent.click(await screen.findByRole('button', { name: `Xem ảnh ${fileName}` }));
    return screen.findByRole('dialog', { name: `Ảnh ${fileName}` });
  }

  it('thấy góp ý của khách, trả lời được, góp ý khách không có nút Xoá', async () => {
    const { fake } = setup(
      {
        albums: [album('a1', { status: 'SUBMITTED', photos: [picked(1)], choosers: [{ id: 'c1', displayName: 'Cô dâu' }] })],
        comments: [guestComment],
      },
      '/studio/albums/a1',
    );
    const viewer = await openViewer();
    expect(within(viewer).getByRole('img', { name: 'Cô dâu đã chọn' })).toBeInTheDocument();
    // jsdom không có matchMedia nên coi như màn hẹp: góp ý đóng sẵn.
    const toggle = within(viewer).getByRole('button', { name: 'Góp ý (1)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    const list = within(viewer).getByRole('list', { name: 'Góp ý' });
    await within(list).findByText('Làm mịn da giúp em');
    expect(within(list).queryByRole('button', { name: 'Xoá' })).not.toBeInTheDocument();

    fireEvent.change(within(viewer).getByLabelText('Trả lời góp ý'), { target: { value: '  Dạ studio sửa ạ  ' } });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Gửi góp ý' }));
    expect(await within(list).findByText('Dạ studio sửa ạ')).toBeInTheDocument();
    expect(within(list).getByText('Studio Ánh Dương')).toBeInTheDocument();
    expect(within(list).getByText('Studio')).toBeInTheDocument();
    expect(fake.callsTo('POST', `/api/albums/a1/photos/${studioPhoto(1).id}/comments`)[0]?.body).toEqual({ body: 'Dạ studio sửa ạ' });
    expect(within(list).getByRole('button', { name: 'Xoá' })).toBeInTheDocument();
  });

  it('xử lý từng góp ý, giữ ảnh trong bộ lọc tới khi xử lý hết và mở lại được', async () => {
    setup(
      {
        albums: [album('a1', { status: 'EDITING', photos: [picked(1), picked(2)] })],
        comments: [
          guestComment,
          { ...guestComment, id: 'g2', body: 'Làm sáng mặt' },
        ],
      },
      '/studio/albums/a1',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Cần xử lý 1' }));
    expect(screen.queryByText(/góp ý cần xử lý/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xem ảnh IMG_0002.jpg' })).not.toBeInTheDocument();

    const viewer = await openViewer();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Góp ý (2)' }));
    const first = within(viewer).getByText('Làm mịn da giúp em').closest('li')!;
    const second = within(viewer).getByText('Làm sáng mặt').closest('li')!;
    fireEvent.click(within(first).getByRole('button', { name: 'Đánh dấu đã xử lý' }));
    await within(first).findByRole('button', { name: 'Mở lại' });
    expect(screen.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' })).toBeInTheDocument();

    fireEvent.click(within(second).getByRole('button', { name: 'Đánh dấu đã xử lý' }));
    await within(second).findByRole('button', { name: 'Mở lại' });
    expect(screen.queryByRole('button', { name: 'Xem ảnh IMG_0001.jpg' })).not.toBeInTheDocument();

    fireEvent.click(within(first).getByRole('button', { name: 'Mở lại' }));
    expect(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' })).toBeInTheDocument();
  });

  it('trả lời: Enter gửi, Shift+Enter không gửi, ô trống không gửi được', async () => {
    const { fake } = setup({ albums: [album('a1', { photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    const viewer = await openViewer();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Góp ý (0)' }));
    expect(within(viewer).getByText('Chưa có góp ý cho ảnh này.')).toBeInTheDocument();
    const box = within(viewer).getByLabelText('Trả lời góp ý');
    const send = within(viewer).getByRole('button', { name: 'Gửi góp ý' });
    expect(send).toBeDisabled();

    fireEvent.change(box, { target: { value: '   ' } });
    expect(send).toBeDisabled();
    fireEvent.keyDown(box, { key: 'Enter' });

    fireEvent.change(box, { target: { value: 'Dạ' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(fake.callsTo('POST', `/api/albums/a1/photos/${studioPhoto(1).id}/comments`)).toHaveLength(0);

    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(fake.callsTo('POST', `/api/albums/a1/photos/${studioPhoto(1).id}/comments`)).toHaveLength(1));
    await waitFor(() => expect(box).toHaveValue(''));
  });

  it('đóng góp ý bằng nút trong khung, chuyển ảnh vẫn giữ trạng thái đóng / mở', async () => {
    setup({ albums: [album('a1', { photos: [studioPhoto(1), studioPhoto(2), studioPhoto(3)] })] }, '/studio/albums/a1');
    const viewer = await openViewer();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Góp ý (0)' }));
    fireEvent.change(within(viewer).getByLabelText('Trả lời góp ý'), { target: { value: 'Nháp ảnh đầu' } });
    const nextButton = within(viewer).getByRole('button', { name: 'Ảnh sau' });
    fireEvent.click(nextButton);
    const next = await screen.findByRole('dialog', { name: 'Ảnh IMG_0002.jpg' });
    expect(next).toBe(viewer);
    expect(within(next).getByRole('button', { name: 'Ảnh sau' })).toBe(nextButton);
    expect(within(next).getByTestId('preview-placeholder')).toHaveAttribute('src', '/t/2.webp');
    fireEvent.load(within(next).getByRole('img', { name: 'IMG_0002.jpg' }));
    expect(within(next).queryByTestId('preview-placeholder')).not.toBeInTheDocument();
    expect(within(next).getByRole('button', { name: 'Góp ý (0)' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(next).getByLabelText('Trả lời góp ý')).toHaveValue('');
    fireEvent.click(within(next).getByRole('button', { name: 'Đóng góp ý' }));
    expect(within(next).queryByLabelText('Trả lời góp ý')).not.toBeInTheDocument();
    expect(within(next).getByRole('button', { name: 'Góp ý (0)' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('ảnh khách chưa chọn: tim rỗng', async () => {
    setup({ albums: [album('a1', { photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    const viewer = await openViewer();
    expect(within(viewer).getByRole('img', { name: 'Khách chưa chọn ảnh này' })).toBeInTheDocument();
  });

  it('nhiều người chọn: tim kèm số người, tên nằm trong nhãn', async () => {
    setup(
      {
        albums: [
          album('a1', {
            photos: [studioPhoto(1, { pickedBy: ['c1', 'c2'] })],
            choosers: [
              { id: 'c1', displayName: 'Cô dâu' },
              { id: 'c2', displayName: 'Mẹ' },
            ],
          }),
        ],
      },
      '/studio/albums/a1',
    );
    const viewer = await openViewer();
    const heart = within(viewer).getByRole('img', { name: 'Cô dâu, Mẹ đã chọn' });
    expect(heart).toHaveTextContent('2');
    expect(within(viewer).queryByText(/bởi/)).not.toBeInTheDocument();
  });

  it('phóng to / thu nhỏ bằng nút trên thanh trên cùng', async () => {
    setup({ albums: [album('a1', { photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    const viewer = await openViewer();
    const reset = within(viewer).getByRole('button', { name: 'Về kích thước gốc' });
    expect(reset).toHaveTextContent('100%');
    expect(reset).toBeDisabled();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Phóng to' }));
    expect(reset).not.toHaveTextContent('100%');
    fireEvent.click(reset);
    expect(reset).toHaveTextContent('100%');
  });

  it('đặt ảnh bìa', async () => {
    const { fake } = setup({ albums: [album('a1', { photos: [studioPhoto(1), studioPhoto(2)] })] }, '/studio/albums/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0002.jpg' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đặt làm ảnh bìa' }));
    expect(screen.queryByRole('dialog', { name: 'Ảnh IMG_0002.jpg' })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Kéo để căn ảnh bìa' })).toHaveFocus();
    expect(fake.callsTo('PATCH', '/api/albums/a1/cover')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ảnh bìa' }));
    expect(screen.getByRole('button', { name: 'Đang lưu…' })).toBeDisabled();
    expect(await screen.findByText('Đã lưu ảnh bìa')).toBeInTheDocument();
    expect(fake.callsTo('PATCH', '/api/albums/a1/cover')[0]?.body).toEqual({
      coverPhotoId: studioPhoto(2).id, coverPosition: { x: 50, y: 50 },
    });
  });

  it('xoá ảnh: huỷ thì không gọi server; xác nhận thì xoá và chuyển sang ảnh kế', async () => {
    const { fake } = setup({ albums: [album('a1', { photos: [studioPhoto(1), studioPhoto(2)] })] }, '/studio/albums/a1');
    const viewer = await openViewer();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Xoá ảnh' }));
    await confirmIn(/Xoá ảnh IMG_0001.jpg/, 'Huỷ');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Xoá ảnh IMG_0001.jpg/ })).not.toBeInTheDocument());
    expect(fake.callsTo('DELETE', `/api/albums/a1/photos/${studioPhoto(1).id}`)).toHaveLength(0);

    fireEvent.click(within(viewer).getByRole('button', { name: 'Xoá ảnh' }));
    await confirmIn(/Xoá ảnh IMG_0001.jpg/, 'Xoá ảnh');
    expect(await screen.findByRole('dialog', { name: 'Ảnh IMG_0002.jpg' })).toBeInTheDocument();
    expect(fake.callsTo('DELETE', `/api/albums/a1/photos/${studioPhoto(1).id}`)).toHaveLength(1);
  });

  it('ảnh có bản sửa: so sánh bật sẵn, tắt đi thì phóng được', async () => {
    const edited = { id: 'e1', fileName: 'IMG_0001.jpg', thumbUrl: '/e/t', previewUrl: '/e/p' };
    setup({ albums: [album('a1', { status: 'EDITING', photos: [picked(1, { edited })] })] }, '/studio/albums/a1');
    const viewer = await openViewer();
    const toggle = within(viewer).getByRole('button', { name: 'So sánh trước/sau' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(within(viewer).getByRole('slider')).toBeInTheDocument();
    expect(within(viewer).getAllByTestId('preview-placeholder').map((image) => image.getAttribute('src')))
      .toEqual(['/t/1.webp', '/e/t']);
    expect(within(viewer).queryByRole('button', { name: 'Phóng to' })).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(within(viewer).queryByRole('slider')).not.toBeInTheDocument();
    expect(within(viewer).getByRole('button', { name: 'Phóng to' })).toBeInTheDocument();
  });

  it('mobile: so sánh bằng hai bản 960 px, phóng ảnh gốc bằng bản 1600 px', async () => {
    vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: query.startsWith('(width < 768px)') }));
    const edited = { id: 'e1', fileName: 'IMG_0001.jpg', thumbUrl: '/e/t', previewUrl: '/e/p', mobilePreviewUrl: '/e/960' };
    setup({ albums: [album('a1', { status: 'EDITING', photos: [picked(1, { edited, mobilePreviewUrl: '/p/960' })] })] }, '/studio/albums/a1');
    const viewer = within(await openViewer());
    expect(viewer.getByRole('img', { name: 'IMG_0001.jpg (ảnh gốc)' })).toHaveAttribute('src', '/p/960');
    expect(viewer.getByRole('img', { name: 'IMG_0001.jpg (bản chỉnh sửa)' })).toHaveAttribute('src', '/e/960');
    fireEvent.click(viewer.getByRole('button', { name: 'So sánh trước/sau' }));
    fireEvent.click(viewer.getByRole('button', { name: 'Phóng to' }));
    expect(viewer.getByTestId('zoom-preview')).toHaveAttribute('src', '/p/1.webp');
  });

  it('ảnh chưa có bản sửa: không có nút so sánh', async () => {
    setup({ albums: [album('a1', { photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    const viewer = await openViewer();
    expect(within(viewer).queryByRole('button', { name: 'So sánh trước/sau' })).not.toBeInTheDocument();
  });

  it('xem nét vẽ của khách: tắt so sánh để thấy nét trên ảnh gốc', async () => {
    const edited = { id: 'e1', fileName: 'IMG_0001.jpg', thumbUrl: '/e/t', previewUrl: '/e/p' };
    setup(
      {
        albums: [album('a1', { status: 'EDITING', photos: [picked(1, { edited, commentCount: 1 })], choosers: [{ id: 'c1', displayName: 'Cô dâu' }] })],
        comments: [{ ...guestComment, body: null, drawing: [[{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }]] }],
      },
      '/studio/albums/a1',
    );
    const viewer = await openViewer();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Góp ý (1)' }));
    expect(await within(viewer).findByText('Khoanh vùng trên ảnh')).toBeInTheDocument();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Xem nét vẽ' }));
    expect(within(viewer).getByRole('button', { name: 'Ẩn nét vẽ' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(viewer).getByRole('button', { name: 'So sánh trước/sau' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(viewer).queryByRole('slider')).not.toBeInTheDocument();
  });
});

describe('trang chi tiết album', () => {
  it('căn ảnh bìa trên khung xem trước, chỉ ghi vị trí sau khi lưu', async () => {
    const photo = studioPhoto(1);
    const { fake } = setup({ albums: [album('a1', { coverUrl: photo.previewUrl, photos: [photo] })] }, '/studio/albums/a1');
    await screen.findByRole('button', { name: 'Căn ảnh bìa' });
    const heading = screen.getByRole('heading', { level: 1 });
    const image = heading.closest('div.relative')?.querySelector('img');
    if (!image) throw new Error('Thiếu ảnh bìa');
    Object.defineProperties(image, { naturalWidth: { value: 800 }, naturalHeight: { value: 800 } });

    const startEditing = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Căn ảnh bìa' }));
      const editor = screen.getByRole('group', { name: 'Kéo để căn ảnh bìa' });
      vi.spyOn(editor, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 320));
      editor.setPointerCapture = vi.fn();
      return editor;
    };
    const editor = startEditing();
    fireEvent.pointerDown(editor, { pointerId: 1, button: 0, clientX: 120, clientY: 120 });
    fireEvent.pointerMove(editor, { pointerId: 1, clientX: 120, clientY: 216 });
    expect(image).toHaveStyle({ objectPosition: '50% 30%' });
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(image).toHaveStyle({ objectPosition: '50% 50%' });
    expect(fake.callsTo('PATCH', '/api/albums/a1/cover')).toHaveLength(0);

    fireEvent.keyDown(startEditing(), { key: 'ArrowDown' });
    expect(image).toHaveStyle({ objectPosition: '50% 45%' });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ảnh bìa' }));
    expect(await screen.findByText('Đã lưu ảnh bìa')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Căn ảnh bìa' })).toBeEnabled();
    expect(image).toHaveStyle({ objectPosition: '50% 45%' });
    expect(fake.callsTo('PATCH', '/api/albums/a1/cover')[0]?.body).toEqual({
      coverPhotoId: photo.id, coverPosition: { x: 50, y: 45 },
    });
  });

  it('chọn bìa mới rồi vào thẳng khung căn ảnh, có thể huỷ để trở về bìa cũ', async () => {
    const current = studioPhoto(1);
    const photo = studioPhoto(2);
    const { fake } = setup({ albums: [album('a1', {
      photos: [current, photo], coverPhotoId: current.id, coverUrl: current.previewUrl, coverPosition: { x: 30, y: 70 },
    })] }, '/studio/albums/a1');
    await screen.findByRole('button', { name: 'Đổi ảnh bìa' });
    const pickPhoto = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Đổi ảnh bìa' }));
      const picker = screen.getByRole('dialog', { name: 'Chọn ảnh bìa' });
      fireEvent.click(within(picker).getByRole('button', { name: `Chọn ${photo.fileName} làm ảnh bìa` }));
      expect(picker).not.toBeInTheDocument();
      return screen.getByRole('group', { name: 'Kéo để căn ảnh bìa' });
    };
    const heading = screen.getByRole('heading', { level: 1 });
    const image = heading.closest('div.relative')?.querySelector('img');
    if (!image) throw new Error('Thiếu ảnh bìa');
    pickPhoto();
    expect(image).toHaveAttribute('src', photo.previewUrl);
    expect(image).toHaveStyle({ objectPosition: '50% 50%' });
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(image).toHaveAttribute('src', current.previewUrl);
    expect(image).toHaveStyle({ objectPosition: '30% 70%' });
    expect(fake.callsTo('PATCH', '/api/albums/a1/cover')).toHaveLength(0);

    const editor = pickPhoto();
    Object.defineProperties(image, { naturalWidth: { value: 800 }, naturalHeight: { value: 800 } });
    vi.spyOn(editor, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 320));
    fireEvent.keyDown(editor, { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ảnh bìa' }));
    expect(await screen.findByText('Đã lưu ảnh bìa')).toBeInTheDocument();
    expect(fake.callsTo('PATCH', '/api/albums/a1/cover')[0]?.body).toEqual({
      coverPhotoId: photo.id, coverPosition: { x: 50, y: 45 },
    });
    expect(image).toHaveAttribute('src', photo.previewUrl);
    expect(image).toHaveStyle({ objectPosition: '50% 45%' });
  });

  it('ảnh bìa làm nền phần đầu trang, tiêu đề vẫn là heading', async () => {
    setup({ albums: [album('a1', { title: 'Cưới Mai & Nam', coverUrl: '/cover/a1.jpg', photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    const heading = await screen.findByRole('heading', { level: 1, name: /Cưới Mai & Nam/ });
    expect(heading.closest('div.relative')?.querySelector('img')).toHaveAttribute('src', '/cover/a1.jpg');
  });

  it('chưa có ảnh bìa: không có ảnh nền', async () => {
    setup({ albums: [album('a1', { title: 'Cưới Mai & Nam', photos: [studioPhoto(1)] })] }, '/studio/albums/a1');
    const heading = await screen.findByRole('heading', { level: 1, name: /Cưới Mai & Nam/ });
    expect(heading.closest('div.relative')?.querySelector('img')).toBeNull();
  });

  it('ô ảnh trong lưới: tim kèm tên người chọn, số góp ý, nhãn đã sửa', async () => {
    const edited = { id: 'e1', fileName: 'IMG_0001.jpg', thumbUrl: '/e/t', previewUrl: '/e/p' };
    setup(
      {
        albums: [
          album('a1', {
            photos: [studioPhoto(1, { pickedBy: ['c1', 'c2'], commentCount: 3, edited }), studioPhoto(2)],
            choosers: [
              { id: 'c1', displayName: 'Cô dâu' },
              { id: 'c2', displayName: 'Mẹ' },
            ],
          }),
        ],
      },
      '/studio/albums/a1',
    );
    const tile = (await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' })).parentElement;
    if (!tile) throw new Error('thiếu ô ảnh');
    expect(within(tile).getByTitle('Cô dâu, Mẹ đã chọn')).toHaveTextContent('Cô dâu +1');
    expect(within(tile).getByText('3')).toBeInTheDocument();
    expect(within(tile).getByText('Đã sửa')).toBeInTheDocument();

    const plain = screen.getByRole('button', { name: 'Xem ảnh IMG_0002.jpg' }).parentElement;
    if (!plain) throw new Error('thiếu ô ảnh');
    expect(within(plain).queryByTitle(/đã chọn/)).not.toBeInTheDocument();
    expect(within(plain).queryByText('Đã sửa')).not.toBeInTheDocument();
  });
});

describe('ảnh khách chọn để in', () => {
  it('gom ảnh in vào một bộ lọc, giữ nhãn và chỉ đếm mỗi ảnh một lần', async () => {
    setup({ albums: [album('a1', {
      gatePhotoCount: 1, tablePhotoCount: 2,
      photos: [studioPhoto(1, { gatePrint: true, tablePrint: true }), studioPhoto(2, { tablePrint: true }), studioPhoto(3)],
    })] }, '/studio/albums/a1');
    const first = await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' });
    expect(first.parentElement).toHaveTextContent('Ảnh cổng');
    expect(first.parentElement).toHaveTextContent('Ảnh để bàn');
    const filters = within(screen.getByRole('group', { name: 'Lọc ảnh' }));
    fireEvent.click(filters.getByRole('button', { name: 'Ảnh in 2' }));
    expect(first).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xem ảnh IMG_0002.jpg' }).parentElement).toHaveTextContent('Ảnh để bàn');
    expect(screen.queryByRole('button', { name: 'Xem ảnh IMG_0003.jpg' })).not.toBeInTheDocument();
    fireEvent.click(first);
    const viewer = within(await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' }));
    const labels = within(viewer.getByRole('group', { name: 'Ảnh in' }));
    expect(labels.getByText('Ảnh cổng')).toBeVisible();
    expect(labels.getByText('Ảnh để bàn')).toBeVisible();
    fireEvent.click(viewer.getByRole('button', { name: 'Ảnh sau' }));
    expect(labels.queryByText('Ảnh cổng')).not.toBeInTheDocument();
    expect(labels.getByText('Ảnh để bàn')).toBeVisible();
  });
});

describe('xuất danh sách', () => {
  it('mặc định chỉ ảnh khách chọn, không đuôi file; đổi sang tất cả + kèm đuôi', async () => {
    setup({ albums: [album('a1', {
      status: 'SUBMITTED',
      photos: [picked(1), studioPhoto(2, { gatePrint: true, tablePrint: true }), { ...picked(3), tablePrint: true }],
    })] }, '/studio/albums/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Xuất danh sách' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xuất danh sách ảnh' });
    const filter = within(dialog).getByLabelText('Chuỗi lọc Lightroom');
    expect(filter).toHaveValue('IMG_0001, IMG_0003');
    fireEvent.click(within(dialog).getByRole('radio', { name: /Tất cả/ }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Kèm đuôi file' }));
    expect(filter).toHaveValue('IMG_0001.jpg, IMG_0002.jpg, IMG_0003.jpg');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Ảnh cổng (1)' }));
    expect(filter).toHaveValue('IMG_0002.jpg');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Ảnh để bàn (2)' }));
    expect(filter).toHaveValue('IMG_0002.jpg, IMG_0003.jpg');
  });
});

function saveStudioInfo() {
  fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
}

describe('cài đặt studio', () => {
  it('nút lưu gói vẫn hiện và chỉ bấm được khi form có thay đổi', async () => {
    setup({ albums: [] }, '/studio/settings');
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo gói chụp' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Tạo gói chụp' }));
    const save = dialog.getByRole('button', { name: 'Lưu gói' });
    const name = dialog.getByLabelText('Tên gói');

    expect(dialog.getByLabelText('Số lượng ảnh cổng')).toHaveValue(0);
    expect(dialog.getByLabelText('Số lượng ảnh để bàn')).toHaveValue(0);
    expect(save).toBeDisabled();
    fireEvent.change(name, { target: { value: 'Gói thử' } });
    expect(save).toBeEnabled();
    fireEvent.change(name, { target: { value: '' } });
    expect(save).toBeDisabled();
  });

  it('số điện thoại sai: báo lỗi, không gọi server; đúng thì lưu', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    const phone = await screen.findByLabelText(/^Số điện thoại liên hệ/);
    fireEvent.change(phone, { target: { value: 'abc' } });
    const form = phone.closest('form');
    if (!form) throw new Error('không thấy form');
    fireEvent.click(within(form).getByRole('button', { name: /Lưu/ }));
    expect(await within(form).findByText('Số điện thoại không hợp lệ')).toBeInTheDocument();
    expect(fake.callsTo('PATCH', '/api/studio')).toHaveLength(0);

    fireEvent.change(phone, { target: { value: '0901 234 567' } });
    fireEvent.click(within(form).getByRole('button', { name: /Lưu/ }));
    await waitFor(() => expect(fake.state.settings.phone).toBe('0901 234 567'));
  });

  it('lưu địa chỉ, website, email; website thiếu https:// thì hiện lại bản đã chuẩn hoá', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    const address = await screen.findByLabelText(/^Địa chỉ/);
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    fireEvent.change(address, { target: { value: 'Địa chỉ tạm' } });
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeEnabled();
    fireEvent.change(address, { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    fireEvent.change(address, { target: { value: '12 Lê Lợi, Q1' } });
    type(/^Website/, 'studio.vn');
    type(/^Email liên hệ/, 'lienhe@studio.vn');
    const form = address.closest('form');
    if (!form) throw new Error('không thấy form');
    fireEvent.click(within(form).getByRole('button', { name: 'Lưu' }));
    await waitFor(() =>
      expect(fake.callsTo('PATCH', '/api/studio')[0]?.body).toMatchObject({
        address: '12 Lê Lợi, Q1',
        website: 'https://studio.vn',
        email: 'lienhe@studio.vn',
        primaryColor: null,
      }),
    );
    await screen.findByText('Đã lưu thông tin studio');
    expect(screen.getByDisplayValue('https://studio.vn')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
  });

  it('email và website sai: báo lỗi dưới ô, không gọi server', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    await screen.findByLabelText(/^Email liên hệ/);
    type(/^Email liên hệ/, 'khong-phai-email');
    type(/^Website/, 'javascript:alert(1)');
    saveStudioInfo();
    expect(await screen.findByText('Email không hợp lệ')).toBeInTheDocument();
    expect(screen.getByText('Địa chỉ website không hợp lệ')).toBeInTheDocument();
    expect(fake.callsTo('PATCH', '/api/studio')).toHaveLength(0);
  });

  it('màu chủ đạo: chọn màu gợi ý rồi lưu thì cả trang quản lý đổi màu; chọn Đỏ son là về mặc định', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    expect(await screen.findByRole('button', { name: 'Đỏ son (mặc định)' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(await screen.findByRole('button', { name: 'Xanh dương' }));
    expect(screen.getByRole('button', { name: 'Xanh dương' })).toHaveAttribute('aria-pressed', 'true');
    saveStudioInfo();
    await waitFor(() => expect(fake.state.settings.primaryColor).toBe('#1d4ed8'));
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--brand-primary')).toBe('#1d4ed8'));
    expect(document.documentElement.style.getPropertyValue('--brand-on-primary')).toBe('#ffffff');

    fireEvent.click(screen.getByRole('button', { name: 'Đỏ son (mặc định)' }));
    saveStudioInfo();
    await waitFor(() => expect(fake.state.settings.primaryColor).toBeNull());
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--brand-primary')).toBe(''));
  });

  it('màu tuỳ chọn quá nhạt: hiện cảnh báo nhưng vẫn cho lưu', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    const picker = await screen.findByLabelText('Màu tuỳ chọn');
    expect(screen.queryByText(/Màu này khá nhạt/)).not.toBeInTheDocument();
    fireEvent.change(picker, { target: { value: '#FDE68A' } });
    expect(screen.getByText(/Màu này khá nhạt/)).toBeInTheDocument();
    saveStudioInfo();
    await waitFor(() => expect(fake.state.settings.primaryColor).toBe('#fde68a'));
  });

  it('màu pastel: chọn trong bảng màu rồi lưu làm màu chủ đạo', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    const palette = await screen.findByRole('group', { name: 'Màu pastel' });
    const preview = screen.getByRole('figure', { name: 'Xem trước album khách' });
    expect(preview.style.getPropertyValue('--color-primary-fill')).toBe('#a51e33');
    const swatch = within(palette).getByRole('button', { name: 'Xanh dương pastel' });
    fireEvent.click(swatch);
    expect(swatch).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Màu tuỳ chọn')).toHaveValue('#b2ccfa');
    expect(preview.style.getPropertyValue('--color-primary-fill')).toBe('#b2ccfa');
    expect(preview.style.getPropertyValue('--color-on-primary-fill')).toBe('#171717');
    expect(fake.callsTo('PATCH', '/api/studio')).toHaveLength(0);
    saveStudioInfo();
    await waitFor(() => expect(fake.state.settings.primaryColor).toBe('#b2ccfa'));
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--brand-primary')).toBe('#b2ccfa'));
    expect(document.documentElement.style.getPropertyValue('--brand-on-primary')).toBe('#171717');
  });

  it('logo: tải lên thì hiện ảnh, xoá thì về "Chưa có logo"', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    const file = new File([new Uint8Array(100)], 'logo.png', { type: 'image/png' });
    fireEvent.change(await screen.findByLabelText('Tải logo lên'), { target: { files: [file] } });
    expect(await screen.findByRole('img', { name: 'Logo studio' })).toHaveAttribute('src', 'https://s3.test/studios/s1/logo/1.png');
    expect(fake.callsTo('PUT', '/studios/s1/logo/1.png')).toHaveLength(1);
    expect(fake.callsTo('PUT', '/api/studio/logo')[0]?.body).toEqual({ key: 'studios/s1/logo/1.png' });

    fireEvent.click(screen.getByRole('button', { name: 'Xoá logo' }));
    expect(await screen.findByText('Chưa có logo')).toBeInTheDocument();
  });

  it('logo quá 2MB hoặc sai định dạng: báo lỗi, không gọi server', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'logo.png', { type: 'image/png' });
    fireEvent.change(await screen.findByLabelText('Tải logo lên'), { target: { files: [big] } });
    expect(await screen.findByText('Logo tối đa 2MB')).toBeInTheDocument();
    const svg = new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' });
    fireEvent.change(screen.getByLabelText('Tải logo lên'), { target: { files: [svg] } });
    expect(await screen.findByText('Logo chỉ nhận ảnh JPEG, PNG hoặc WebP')).toBeInTheDocument();
    expect(fake.callsTo('POST', '/api/studio/logo/upload')).toHaveLength(0);
  });

  it('server từ chối logo (file hỏng): báo lỗi, giữ nguyên logo cũ', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    fake.failNext('PUT /api/studio/logo', 422, 'Logo phải là ảnh JPEG, PNG hoặc WebP hợp lệ');
    const file = new File([new Uint8Array(100)], 'logo.png', { type: 'image/png' });
    fireEvent.change(await screen.findByLabelText('Tải logo lên'), { target: { files: [file] } });
    expect(await screen.findByText('Logo phải là ảnh JPEG, PNG hoặc WebP hợp lệ')).toBeInTheDocument();
    expect(screen.getByText('Chưa có logo')).toBeInTheDocument();
  });

  it('tag góp ý: thêm, sắp xếp và xoá đều tự lưu, chặn tag trùng', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    const draft = await screen.findByLabelText('Tag mới');
    const tags = within(screen.getByRole('region', { name: 'Tag góp ý nhanh' }));
    const add = tags.getByRole('button', { name: 'Thêm' });
    expect(tags.queryByRole('button', { name: 'Lưu danh sách tag' })).not.toBeInTheDocument();
    fireEvent.change(draft, { target: { value: 'làm mịn da' } });
    fireEvent.click(add);
    expect(await screen.findByText('Có tag bị trùng')).toBeInTheDocument();
    expect(fake.callsTo('PUT', '/api/studio/tag-presets')).toHaveLength(0);

    fireEvent.change(draft, { target: { value: 'Xoá phông' } });
    fireEvent.click(add);
    const remove = await tags.findByRole('button', { name: 'Xoá tag Xoá phông' });
    expect(fake.state.tags).toEqual([...DEFAULT_TAG_PRESETS, 'Xoá phông']);
    expect(draft).toHaveValue('');

    fireEvent.click(tags.getByRole('button', { name: 'Đưa Xoá phông lên' }));
    await waitFor(() => expect(remove).toBeEnabled());
    expect(fake.state.tags).toEqual([...DEFAULT_TAG_PRESETS.slice(0, -1), 'Xoá phông', 'Cắt lại khung ảnh']);

    fireEvent.click(remove);
    await waitFor(() => expect(remove).not.toBeInTheDocument());
    expect(fake.state.tags).toEqual(DEFAULT_TAG_PRESETS);
  });

  it('giữ nội dung tag mới để thử lại khi lưu thất bại', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    const draft = await screen.findByLabelText('Tag mới');
    const add = within(screen.getByRole('region', { name: 'Tag góp ý nhanh' })).getByRole('button', { name: 'Thêm' });
    fake.failNext('PUT /api/studio/tag-presets', 500, 'Chưa lưu được tag');
    fireEvent.change(draft, { target: { value: 'Xoá phông' } });
    fireEvent.click(add);
    expect(await screen.findByText('Chưa lưu được tag')).toBeInTheDocument();
    expect(draft).toHaveValue('Xoá phông');
    expect(fake.state.tags).toEqual(DEFAULT_TAG_PRESETS);
    fireEvent.click(add);
    expect(await screen.findByRole('button', { name: 'Xoá tag Xoá phông' })).toBeInTheDocument();
    expect(fake.state.tags).toEqual([...DEFAULT_TAG_PRESETS, 'Xoá phông']);
  });
});

describe('dọn ảnh hết hạn', () => {
  it('cảnh báo trên danh sách album và dẫn thẳng đến cài đặt hạn lưu trữ', async () => {
    const archived = album('a1', {
      title: 'Ảnh tiệc cưới',
      storageCleanup: { state: 'scheduled', eligibleAt: '2026-12-15T02:00:00.000Z' },
    });
    setup({ albums: [archived] });
    const warning = await screen.findByText('1 album sắp bị xoá ảnh khỏi kho');
    fireEvent.click(warning);
    fireEvent.click(screen.getByRole('link', { name: 'Ảnh tiệc cưới (CODE-a1)' }));
    const status = await screen.findByRole('region', { name: 'Trạng thái lưu trữ ảnh' });
    expect(status).toHaveTextContent('15/12/2026');
    expect(screen.getByRole('tab', { name: 'Cài đặt' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Hạn lưu trữ' })).toBeEnabled();
  });

  it('thay ảnh đã dọn bằng trạng thái, vẫn mở được thông tin ảnh và góp ý', async () => {
    const photo = studioPhoto(1, { thumbUrl: null, previewUrl: null, commentCount: 1 });
    const comment: Comment = {
      id: 'c1', photoId: photo.id, author: { name: 'Khách', kind: 'chooser', id: 'chooser1' },
      body: 'Giữ ảnh này', tags: [], drawing: null, mine: false, createdAt: '2026-12-01T00:00:00.000Z',
    };
    const { container } = setup({
      albums: [album('a1', {
        status: 'SENT', photos: [photo], storageCleanup: { state: 'purged', purgedAt: '2026-12-08T02:00:00.000Z' },
      })],
      comments: [comment],
    }, '/studio/albums/a1?tab=upload');
    expect(await screen.findByText('Đã xoá ảnh khỏi kho')).toBeInTheDocument();
    expect(container.querySelector('main img')).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Upload' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `Xem thông tin ảnh ${photo.fileName}` }));
    const viewer = screen.getByRole('dialog', { name: `Ảnh ${photo.fileName}` });
    expect(within(viewer).getByText('Đã xoá ảnh khỏi kho')).toBeInTheDocument();
    expect(viewer.querySelector('img')).toBeNull();
    fireEvent.click(await within(viewer).findByRole('button', { name: 'Góp ý (1)' }));
    expect(await within(viewer).findByText('Giữ ảnh này')).toBeInTheDocument();
  });

  it('giữ hạn mức đã tăng nếu form đang mở chỉ sửa tên album', async () => {
    const { fake } = setup({ albums: [album('a1', { quota: 30 })] }, '/studio/albums/a1?tab=settings');
    expect(await screen.findByLabelText(/^Số ảnh được chọn/)).toHaveValue(30);

    fake.state.albums.set('a1', album('a1', { quota: 36 }));
    type('Tên album (khách thấy)', 'Tên album mới');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await screen.findByRole('heading', { name: /Tên album mới/ });
    expect(fake.callsTo('PATCH', '/api/albums/a1')[0]?.body).not.toHaveProperty('quota');
    expect(screen.getByLabelText(/^Số ảnh được chọn/)).toHaveValue(36);
  });

  it('khóa riêng hạn lưu trữ khi đang dọn', async () => {
    const { fake } = setup({ albums: [album('a1', {
      storageCleanup: { state: 'in-progress' },
      storageExpiresAt: '2026-11-01T00:00:00.000Z',
    })] }, '/studio/albums/a1?tab=settings');
    expect(await screen.findByText('Đang dọn ảnh khỏi kho')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hạn lưu trữ' })).toBeDisabled();
    type('Tên album (khách thấy)', 'Vẫn sửa được tên');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await screen.findByRole('heading', { name: /Vẫn sửa được tên/ });
    expect(fake.callsTo('PATCH', '/api/albums/a1')[0]?.body).not.toHaveProperty('storageExpiresAt');
  });
});

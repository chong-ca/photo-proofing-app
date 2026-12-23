import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ADMIN_PASSWORD, adminStudio, createFakeAdminApi, plan } from '../test/fake-admin-api';
import { renderApp } from '../test/render-app';

function setup(opts: Parameters<typeof createFakeAdminApi>[0] = {}, path = '/admin') {
  const fake = createFakeAdminApi(opts);
  vi.stubGlobal('fetch', fake.fetchMock);
  const app = renderApp(path);
  return { fake, ...app };
}

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

const FREE = plan(1, { code: 'free', name: 'Free', albumsPerMonth: 5, isDefault: true });
const STUDIO = plan(2, { code: 'studio', name: 'Studio', priceVnd: 399_000, albumsPerMonth: 30 });
const PRO = plan(3, { code: 'pro', name: 'Pro', priceVnd: 799_000 });

describe('đăng nhập quản trị', () => {
  it('chưa đăng nhập mở /admin/plans: chuyển sang trang đăng nhập', async () => {
    const { router } = setup({ loggedIn: false }, '/admin/plans');
    expect(await screen.findByRole('heading', { name: 'Quản trị hệ thống' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/login');
  });

  it('sai mật khẩu: báo lỗi, vẫn ở trang đăng nhập', async () => {
    const { router } = setup({ loggedIn: false }, '/admin/login');
    await screen.findByLabelText('Email');
    type('Email', 'admin@proofing.local');
    type('Mật khẩu', 'sai-roi');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email hoặc mật khẩu không đúng');
    expect(router.state.location.pathname).toBe('/admin/login');
  });

  it('đúng mật khẩu: vào trang tổng quan', async () => {
    const { router } = setup({ loggedIn: false, studios: [adminStudio(1)] }, '/admin/login');
    await screen.findByLabelText('Email');
    type('Email', 'admin@proofing.local');
    type('Mật khẩu', ADMIN_PASSWORD);
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('heading', { name: 'Tổng quan' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin');
  });

  it('phiên studio không dùng được cho /admin: API trả 401 thì về đăng nhập quản trị', async () => {
    const { fake } = setup({ loggedIn: false });
    expect(await screen.findByRole('heading', { name: 'Quản trị hệ thống' })).toBeInTheDocument();
    expect(fake.callsTo('GET', '/api/admin/overview')).toHaveLength(0);
  });

  it('máy chủ lỗi 500 khi kiểm tra phiên: hiện nút thử lại, không đẩy về đăng nhập', async () => {
    const { fake, router } = setup();
    fake.failNext('GET /api/admin/auth/me', 500, 'boom');
    expect(await screen.findByRole('heading', { name: 'Không kết nối được máy chủ' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('heading', { name: 'Tổng quan' })).toBeInTheDocument();
  });

  it('đăng xuất: về trang đăng nhập, quay lại /admin vẫn bị chặn', async () => {
    const { router } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
    expect(await screen.findByRole('heading', { name: 'Quản trị hệ thống' })).toBeInTheDocument();
    await router.navigate('/admin');
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/login'));
  });
});

describe('tổng quan', () => {
  it('hiện số liệu toàn hệ thống', async () => {
    setup({
      studios: [
        adminStudio(1, { albumCount: 3, photoCount: 1200, storageBytes: 5 * 1024 ** 3 }),
        adminStudio(2, { albumCount: 1, photoCount: 34, suspendedAt: '2026-12-02T00:00:00.000Z' }),
      ],
    });
    // Nav cũng có chữ "Studio" nên chỉ tìm nhãn là <dt>.
    const stat = async (label: string) => (await screen.findByText(label, { selector: 'dt' })).parentElement;
    expect(await stat('Studio')).toHaveTextContent('2');
    expect(await stat('Studio đang khoá')).toHaveTextContent('1');
    expect(await stat('Album')).toHaveTextContent('4');
    expect(await stat('Ảnh')).toHaveTextContent('1.234');
    expect(await stat('Dung lượng ảnh gốc')).toHaveTextContent('5 GB');
  });

  it('lỗi tải số liệu: báo lỗi thay vì hiện số 0', async () => {
    const { fake } = setup();
    fake.failNext('GET /api/admin/overview', 500, 'Máy chủ đang bận');
    expect(await screen.findByRole('alert')).toHaveTextContent('Máy chủ đang bận');
    expect(screen.queryByText('Studio đang khoá')).not.toBeInTheDocument();
  });
});

describe('studio', () => {
  const studios = [
    adminStudio(1, { name: 'Ánh Dương', ownerEmail: 'duong@studio.vn', plan: { id: FREE.id, name: FREE.name }, albumsThisMonth: 4 }),
    adminStudio(2, { name: 'Mây Trắng', ownerEmail: null, suspendedAt: '2026-12-02T00:00:00.000Z' }),
  ];
  const row = async (name: string) => {
    const header = await screen.findByRole('rowheader', { name: new RegExp(name) });
    const tr = header.closest('tr');
    if (!tr) throw new Error(`Không thấy hàng của ${name}`);
    return within(tr);
  };

  it('liệt kê studio kèm gói, email chủ và trạng thái khoá', async () => {
    setup({ studios, plans: [FREE] }, '/admin/studios');
    const first = await row('Ánh Dương');
    expect(first.getByText('duong@studio.vn')).toBeInTheDocument();
    expect(first.getByText('Free')).toBeInTheDocument();
    const second = await row('Mây Trắng');
    expect(second.getByText('Đang khoá')).toBeInTheDocument();
    expect(second.getByText('Chưa gán gói')).toBeInTheDocument();
    expect(second.getByText('Không có chủ studio')).toBeInTheDocument();
  });

  it('chưa có studio nào: hiện trạng thái trống', async () => {
    setup({ studios: [] }, '/admin/studios');
    expect(await screen.findByText('Chưa có studio nào đăng ký.')).toBeInTheDocument();
  });

  it('tìm theo email; không khớp thì báo rõ', async () => {
    setup({ studios }, '/admin/studios');
    await row('Ánh Dương');
    type('Tìm studio', 'DUONG@');
    expect(screen.queryByRole('rowheader', { name: /Mây Trắng/ })).not.toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: /Ánh Dương/ })).toBeInTheDocument();
    type('Tìm studio', 'khong-co');
    expect(screen.getByText('Không có studio nào khớp.')).toBeInTheDocument();
  });

  it('gói hết hạn: đánh dấu "Hết hạn" trên hàng', async () => {
    setup({ studios: [adminStudio(1, { name: 'Cũ', plan: { id: PRO.id, name: 'Pro' }, planExpiresAt: '2020-01-01T00:00:00.000Z' })] }, '/admin/studios');
    expect((await row('Cũ')).getByText(/Hết hạn 01\/01\/2020/)).toBeInTheDocument();
  });

  it('đổi gói: gửi planId mới, hàng hiện tên gói mới', async () => {
    const { fake } = setup({ studios, plans: [FREE, PRO] }, '/admin/studios');
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi gói cho Ánh Dương' }));
    const dialog = await screen.findByRole('dialog', { name: 'Gói của Ánh Dương' });
    await within(dialog).findByRole('option', { name: 'Pro' });
    fireEvent.change(within(dialog).getByLabelText('Gói'), { target: { value: PRO.id } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await (await row('Ánh Dương')).findByText('Pro')).toBeInTheDocument();
    expect(fake.callsTo('PATCH', `/api/admin/studios/${studios[0]?.id}`)[0]?.body).toEqual({ planId: PRO.id, planExpiresAt: null });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('gỡ gói: gửi planId null và bỏ luôn hạn', async () => {
    const { fake } = setup(
      { studios: [adminStudio(1, { name: 'Ánh Dương', plan: { id: PRO.id, name: 'Pro' }, planExpiresAt: '2027-01-01T16:59:59.999Z' })], plans: [PRO] },
      '/admin/studios',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi gói cho Ánh Dương' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Gói'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await (await row('Ánh Dương')).findByText('Chưa gán gói')).toBeInTheDocument();
    expect(fake.callsTo('PATCH', `/api/admin/studios/${adminStudio(1).id}`)[0]?.body).toEqual({ planId: null, planExpiresAt: null });
  });

  it('đổi gói bị server từ chối: giữ hộp thoại và hiện lỗi', async () => {
    const { fake } = setup({ studios, plans: [FREE, PRO] }, '/admin/studios');
    fake.failNext(`PATCH /api/admin/studios/${studios[0]?.id}`, 422, 'Gói không tồn tại');
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi gói cho Ánh Dương' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Gói không tồn tại');
    expect((await row('Ánh Dương')).getByText('Free')).toBeInTheDocument();
  });

  it('khoá studio: hỏi xác nhận rồi mới gửi', async () => {
    const { fake } = setup({ studios }, '/admin/studios');
    const path = `/api/admin/studios/${studios[0]?.id}`;
    fireEvent.click(await screen.findByRole('button', { name: 'Khoá Ánh Dương' }));
    const dialog = await screen.findByRole('dialog', { name: 'Khoá Ánh Dương?' });
    expect(fake.callsTo('PATCH', path)).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Khoá studio' }));
    expect(await (await row('Ánh Dương')).findByText('Đang khoá')).toBeInTheDocument();
    expect(fake.callsTo('PATCH', path)[0]?.body).toEqual({ suspended: true });
  });

  it('huỷ ở hộp xác nhận: không gửi gì', async () => {
    const { fake } = setup({ studios }, '/admin/studios');
    fireEvent.click(await screen.findByRole('button', { name: 'Khoá Ánh Dương' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Huỷ' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fake.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
  });

  it('mở khoá studio đang khoá', async () => {
    const { fake } = setup({ studios }, '/admin/studios');
    fireEvent.click(await screen.findByRole('button', { name: 'Mở khoá Mây Trắng' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Mở khoá Mây Trắng?' })).getByRole('button', { name: 'Mở khoá' }));
    await waitFor(async () => expect((await row('Mây Trắng')).queryByText('Đang khoá')).not.toBeInTheDocument());
    expect(fake.callsTo('PATCH', `/api/admin/studios/${studios[1]?.id}`)[0]?.body).toEqual({ suspended: false });
  });

  it('khoá thất bại: báo lỗi trong hộp thoại, studio vẫn chưa khoá', async () => {
    const { fake } = setup({ studios }, '/admin/studios');
    fake.failNext(`PATCH /api/admin/studios/${studios[0]?.id}`, 404, 'Không tìm thấy studio');
    fireEvent.click(await screen.findByRole('button', { name: 'Khoá Ánh Dương' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Khoá studio' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Không tìm thấy studio');
    expect(fake.state.studios[0]?.suspendedAt).toBeNull();
  });
});

describe('gói', () => {
  const card = async (name: string) => within(await screen.findByRole('listitem', { name: `Gói ${name}` }));

  it('liệt kê gói: giá, giới hạn, nhãn mặc định và đang tắt', async () => {
    setup({ plans: [FREE, STUDIO, { ...PRO, isActive: false }], studios: [adminStudio(1, { plan: { id: FREE.id, name: 'Free' } })] }, '/admin/plans');
    const free = await card('Free');
    expect(free.getByText('Miễn phí')).toBeInTheDocument();
    expect(free.getByText('Mặc định')).toBeInTheDocument();
    expect(free.getByText('Studio đang dùng').nextElementSibling).toHaveTextContent('1');
    expect((await card('Studio')).getByText(/399\.000 ₫/)).toBeInTheDocument();
    const pro = await card('Pro');
    expect(pro.getByText('Không giới hạn')).toBeInTheDocument();
    expect(pro.getByText('Đang tắt')).toBeInTheDocument();
  });

  it('chưa có gói: hiện trạng thái trống', async () => {
    setup({ plans: [] }, '/admin/plans');
    expect(await screen.findByText(/Chưa có gói nào/)).toBeInTheDocument();
  });

  it('tạo gói thiếu/sai dữ liệu: báo lỗi từng ô, không gọi server', async () => {
    const { fake } = setup({ plans: [FREE] }, '/admin/plans');
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo gói' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tạo gói' });
    type(/Mã gói/, 'Gói Lớn!');
    type(/Giá một năm/, '12.5');
    type(/Số album mỗi tháng/, '0');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo gói' }));
    expect(await within(dialog).findByText('Cần nhập tên gói')).toBeInTheDocument();
    expect(within(dialog).getByText('Mã gói chỉ gồm chữ thường, số và dấu gạch ngang')).toBeInTheDocument();
    expect(within(dialog).getByText('Giá phải là số')).toBeInTheDocument();
    expect(within(dialog).getByText('Số album mỗi tháng tối thiểu là 1')).toBeInTheDocument();
    expect(fake.callsTo('POST', '/api/admin/plans')).toHaveLength(0);
  });

  it('tạo gói hợp lệ: gửi số nguyên đồng, để trống số album là không giới hạn', async () => {
    const { fake } = setup({ plans: [FREE] }, '/admin/plans');
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo gói' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tạo gói' });
    type('Tên gói', 'Doanh nghiệp');
    type(/Mã gói/, 'business');
    type(/Giá một năm/, '1500000');
    type(/Thứ tự hiển thị/, '9');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo gói' }));
    expect((await card('Doanh nghiệp')).getByText(/1\.500\.000 ₫/)).toBeInTheDocument();
    expect(fake.callsTo('POST', '/api/admin/plans')[0]?.body).toEqual({
      code: 'business',
      name: 'Doanh nghiệp',
      priceVnd: 1_500_000,
      albumsPerMonth: null,
      isActive: true,
      isDefault: false,
      sortOrder: 9,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('tạo gói trùng mã: hiện lỗi của server, giữ hộp thoại', async () => {
    setup({ plans: [FREE] }, '/admin/plans');
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo gói' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tạo gói' });
    type('Tên gói', 'Free 2');
    type(/Mã gói/, 'free');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo gói' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Mã gói đã tồn tại');
  });

  it('sửa gói: không cho đổi mã, đặt mặc định thì gói cũ mất nhãn mặc định', async () => {
    const { fake } = setup({ plans: [FREE, STUDIO] }, '/admin/plans');
    fireEvent.click(await screen.findByRole('button', { name: 'Sửa gói Studio' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa gói Studio' });
    expect(within(dialog).queryByLabelText(/Mã gói/)).not.toBeInTheDocument();
    type(/Số album mỗi tháng/, '');
    fireEvent.click(within(dialog).getByLabelText(/Gói mặc định/));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await (await card('Studio')).findByText('Mặc định')).toBeInTheDocument();
    await waitFor(async () => expect((await card('Free')).queryByText('Mặc định')).not.toBeInTheDocument());
    expect(fake.callsTo('PATCH', `/api/admin/plans/${STUDIO.id}`)[0]?.body).toMatchObject({ albumsPerMonth: null, isDefault: true, priceVnd: 399_000 });
  });

  it('tắt gói đang là mặc định: chặn ngay ở form', async () => {
    const { fake } = setup({ plans: [FREE] }, '/admin/plans');
    fireEvent.click(await screen.findByRole('button', { name: 'Sửa gói Free' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByLabelText(/Đang bật/));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByText('Gói mặc định phải đang bật')).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
  });

  it('xoá gói không ai dùng: hỏi xác nhận rồi biến mất khỏi danh sách', async () => {
    const { fake } = setup({ plans: [FREE, PRO] }, '/admin/plans');
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá gói Pro' }));
    expect(fake.calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Xoá gói Pro?' })).getByRole('button', { name: 'Xoá gói' }));
    await waitFor(() => expect(screen.queryByRole('listitem', { name: 'Gói Pro' })).not.toBeInTheDocument());
    expect(screen.getByRole('listitem', { name: 'Gói Free' })).toBeInTheDocument();
  });

  it('xoá gói còn studio dùng: báo lỗi, gói vẫn còn', async () => {
    setup({ plans: [FREE, PRO], studios: [adminStudio(1, { plan: { id: PRO.id, name: 'Pro' } })] }, '/admin/plans');
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá gói Pro' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá gói' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Gói đang có studio sử dụng');
    expect(screen.getByRole('listitem', { name: 'Gói Pro' })).toBeInTheDocument();
  });

  it('xoá gói mặc định: server từ chối', async () => {
    setup({ plans: [FREE] }, '/admin/plans');
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá gói Free' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá gói' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Không xoá được gói mặc định');
  });
});

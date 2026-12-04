import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Comment } from '@proofing/shared';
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

  it('đăng xuất: về trang đăng nhập, quay lại /studio vẫn bị chặn', async () => {
    const { router } = setup({ albums: [] });
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
    expect(await screen.findByRole('heading', { name: 'Đăng nhập studio' })).toBeInTheDocument();
    await router.navigate('/studio');
    await waitFor(() => expect(router.state.location.pathname).toBe('/studio/login'));
    expect(await screen.findByRole('heading', { name: 'Đăng nhập studio' })).toBeInTheDocument();
  });
});

describe('danh sách album', () => {
  it('xếp album vào cột theo trạng thái và tìm theo tên hoặc mã', async () => {
    setup({
      albums: [
        album('a1', { title: 'Cưới Mai & Nam', status: 'SELECTING', code: 'DH-01' }),
        album('a2', { title: 'Kỷ yếu 12A1', status: 'SUBMITTED', code: 'KY-02' }),
        album('a3', { title: 'Cưới Lan & Hùng', status: 'SUBMITTED', code: 'DH-03' }),
      ],
    });
    const submitted = await screen.findByRole('region', { name: 'Khách đã chốt' });
    expect(await within(submitted).findByText('Kỷ yếu 12A1')).toBeInTheDocument();
    expect(within(submitted).getByText('Cưới Lan & Hùng')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Đang chọn' })).getByText('Cưới Mai & Nam')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Tìm album'), { target: { value: 'dh-0' } });
    expect(screen.queryByText('Kỷ yếu 12A1')).not.toBeInTheDocument();
    expect(screen.getByText('Cưới Mai & Nam')).toBeInTheDocument();
    expect(screen.getByText('Cưới Lan & Hùng')).toBeInTheDocument();
  });

  it('album quá hạn chọn được đánh dấu', async () => {
    setup({ albums: [album('a1', { status: 'SELECTING', selectionDeadline: '2020-01-01T00:00:00.000Z' })] });
    expect(await screen.findByText(/Quá hạn chọn/)).toBeInTheDocument();
  });

  it('chưa có album: mời tạo album đầu tiên', async () => {
    setup({ albums: [] });
    expect(await screen.findByRole('link', { name: 'Tạo album đầu tiên' })).toBeInTheDocument();
  });
});

describe('tạo album', () => {
  it('thiếu tên và PIN sai định dạng: báo lỗi, không gọi server', async () => {
    const { fake } = setup({ albums: [] }, '/studio/albums/new');
    await screen.findByRole('heading', { name: 'Tạo album' });
    type(/^Mã album/, 'DH-01');
    type(/^PIN/, '12');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo album' }));
    expect(await screen.findByText('Cần nhập tên album')).toBeInTheDocument();
    expect(screen.getByText('PIN gồm 4 đến 6 chữ số')).toBeInTheDocument();
    expect(fake.callsTo('POST', '/api/albums')).toHaveLength(0);
  });

  it('hợp lệ: tạo xong chuyển sang tab Upload của album mới', async () => {
    const { fake, router } = setup({ albums: [] }, '/studio/albums/new');
    await screen.findByRole('heading', { name: 'Tạo album' });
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
    await screen.findByRole('heading', { name: 'Tạo album' });
    type(/^Mã album/, 'DH-01');
    type(/^Tên album/, 'Trùng mã');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo album' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Mã album đã tồn tại');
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
  it('lọc ảnh khách chọn mà chưa có bản sửa', async () => {
    const edited = { id: 'e1', fileName: 'IMG_0002.jpg', thumbUrl: '/e/t', previewUrl: '/e/p' };
    setup(
      { albums: [album('a1', { status: 'EDITING', photos: [picked(1), picked(2, { edited }), studioPhoto(3)] })] },
      '/studio/albums/a1',
    );
    await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' });
    fireEvent.click(screen.getByRole('button', { name: /Chọn mà chưa sửa/ }));
    const tiles = screen.getAllByRole('button', { name: /^Xem ảnh/ });
    expect(tiles.map((b) => b.getAttribute('aria-label'))).toEqual(['Xem ảnh IMG_0001.jpg']);
    fireEvent.click(screen.getByRole('button', { name: /Đã có bản sửa/ }));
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

  it('thấy góp ý của khách, trả lời được, góp ý khách không có nút Xoá', async () => {
    const { fake } = setup(
      {
        albums: [album('a1', { status: 'SUBMITTED', photos: [picked(1)], choosers: [{ id: 'c1', displayName: 'Cô dâu' }] })],
        comments: [guestComment],
      },
      '/studio/albums/a1',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    expect(within(viewer).getByText(/bởi Cô dâu/)).toBeInTheDocument();
    const list = within(viewer).getByRole('list', { name: 'Góp ý' });
    await within(list).findByText('Làm mịn da giúp em');
    expect(within(list).queryByRole('button', { name: 'Xoá' })).not.toBeInTheDocument();

    fireEvent.change(within(viewer).getByLabelText('Trả lời góp ý'), { target: { value: '  Dạ studio sửa ạ  ' } });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Gửi' }));
    expect(await within(list).findByText('Dạ studio sửa ạ')).toBeInTheDocument();
    expect(within(list).getByText('Studio Ánh Dương (studio)')).toBeInTheDocument();
    expect(fake.callsTo('POST', `/api/albums/a1/photos/${studioPhoto(1).id}/comments`)[0]?.body).toEqual({ body: 'Dạ studio sửa ạ' });
    expect(within(list).getByRole('button', { name: 'Xoá' })).toBeInTheDocument();
  });

  it('đặt ảnh bìa', async () => {
    const { fake } = setup({ albums: [album('a1', { photos: [studioPhoto(1), studioPhoto(2)] })] }, '/studio/albums/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0002.jpg' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đặt làm ảnh bìa' }));
    expect(await screen.findByRole('button', { name: 'Đang là ảnh bìa' })).toBeDisabled();
    expect(fake.callsTo('PATCH', '/api/albums/a1')[0]?.body).toEqual({ coverPhotoId: studioPhoto(2).id });
  });

  it('ảnh có bản sửa: bật so sánh trước/sau', async () => {
    const edited = { id: 'e1', fileName: 'IMG_0001.jpg', thumbUrl: '/e/t', previewUrl: '/e/p' };
    setup({ albums: [album('a1', { status: 'EDITING', photos: [picked(1, { edited })] })] }, '/studio/albums/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    const toggle = within(viewer).getByRole('checkbox', { name: 'So sánh trước/sau' });
    if (!(toggle as HTMLInputElement).checked) fireEvent.click(toggle);
    expect(within(viewer).getByRole('slider')).toBeInTheDocument();
  });
});

describe('xuất danh sách', () => {
  it('mặc định chỉ ảnh khách chọn, không đuôi file; đổi sang tất cả + kèm đuôi', async () => {
    setup({ albums: [album('a1', { status: 'SUBMITTED', photos: [picked(1), studioPhoto(2), picked(3)] })] }, '/studio/albums/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Xuất danh sách' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xuất danh sách ảnh' });
    const filter = within(dialog).getByLabelText('Chuỗi lọc Lightroom');
    expect(filter).toHaveValue('IMG_0001, IMG_0003');
    fireEvent.click(within(dialog).getByRole('radio', { name: /Tất cả/ }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Kèm đuôi file' }));
    expect(filter).toHaveValue('IMG_0001.jpg, IMG_0002.jpg, IMG_0003.jpg');
  });
});

describe('cài đặt studio', () => {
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

  it('tag góp ý: thêm, chặn trùng (không phân biệt hoa thường), sắp xếp, xoá rồi lưu', async () => {
    const { fake } = setup({ albums: [] }, '/studio/settings');
    const draft = await screen.findByLabelText('Tag mới');
    const form = draft.closest('form');
    if (!form) throw new Error('không thấy form tag');

    fireEvent.change(draft, { target: { value: 'làm mịn da' } });
    fireEvent.submit(form);
    expect(await screen.findByText('Có tag bị trùng')).toBeInTheDocument();

    fireEvent.change(draft, { target: { value: 'Chỉnh sáng' } });
    fireEvent.submit(form);
    await screen.findByRole('button', { name: 'Xoá tag Chỉnh sáng' });
    fireEvent.click(screen.getByRole('button', { name: 'Đưa Chỉnh sáng lên' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá tag Xoá phông' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu danh sách tag' }));
    await waitFor(() => expect(fake.state.tags).toEqual(['Làm mịn da', 'Chỉnh sáng']));
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createFakeApi, photoId, TOKEN, type FakeOptions } from '../test/fake-public-api';
import { renderApp } from '../test/render-app';

function setup(opts: FakeOptions = {}, { welcomed = true, path = `/a/${TOKEN}` } = {}) {
  const fake = createFakeApi(opts);
  vi.stubGlobal('fetch', fake.fetchMock);
  if (welcomed) localStorage.setItem(`proofing:welcomed:${TOKEN}`, '1');
  const app = renderApp(path);
  return { fake, ...app };
}

async function joinAs(name: string) {
  const dialog = await screen.findByRole('dialog', { name: /Bạn là ai/ });
  fireEvent.change(within(dialog).getByLabelText('Tên của bạn'), { target: { value: name } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: /Bạn là ai/ })).not.toBeInTheDocument());
}

const pickButton = (n: number) => screen.getByRole('button', { name: new RegExp(`(Bỏ chọn|Chọn) IMG_000${n}`) });

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

describe('mở album', () => {
  it('link sai: báo không tìm thấy album', async () => {
    setup({}, { path: '/a/khong-co' });
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy album' })).toBeInTheDocument();
  });

  it('album hết hạn lưu trữ (410)', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ message: 'x' }), { status: 410 }))));
    renderApp(`/a/${TOKEN}`);
    expect(await screen.findByRole('heading', { name: 'Album đã hết hạn lưu trữ' })).toBeInTheDocument();
  });

  it('mất mạng lúc mở: báo lỗi và thử lại được', async () => {
    const fake = createFakeApi();
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockImplementation(fake.fetchMock);
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem(`proofing:welcomed:${TOKEN}`, '1');
    renderApp(`/a/${TOKEN}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('heading', { name: 'Cưới Trang & Tín' })).toBeInTheDocument();
  });

  it('hiện ảnh theo giờ chụp, tên album và tên studio', async () => {
    setup();
    expect(await screen.findByRole('heading', { name: 'Cưới Trang & Tín' })).toBeInTheDocument();
    expect(screen.getByText('Studio Demo')).toBeInTheDocument();
    const tiles = screen.getAllByRole('button', { name: /^Xem ảnh/ });
    expect(tiles.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Xem ảnh IMG_0001.jpg',
      'Xem ảnh IMG_0002.jpg',
      'Xem ảnh IMG_0003.jpg',
      'Xem ảnh IMG_0004.jpg',
    ]);
  });
});

describe('PIN', () => {
  it('sai PIN báo lỗi và xoá ô nhập; đúng PIN thì vào album', async () => {
    const { fake } = setup({ pin: '2468' });
    const input = await screen.findByLabelText('Mã PIN');
    fireEvent.change(input, { target: { value: '1111' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mở album' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('PIN không đúng');
    expect(input).toHaveValue('');

    fireEvent.change(input, { target: { value: '24a68' } });
    expect(input).toHaveValue('2468');
    fireEvent.click(screen.getByRole('button', { name: 'Mở album' }));
    expect(await screen.findByRole('heading', { name: 'Cưới Trang & Tín' })).toBeInTheDocument();
    expect(fake.callsTo('POST', '/unlock')).toHaveLength(2);
  });

  it('PIN dưới 4 số thì chưa cho gửi', async () => {
    setup({ pin: '2468' });
    fireEvent.change(await screen.findByLabelText('Mã PIN'), { target: { value: '12' } });
    expect(screen.getByRole('button', { name: 'Mở album' })).toBeDisabled();
  });

  it('bị khoá do sai nhiều lần: khoá ô nhập và đếm ngược', async () => {
    const { fake } = setup({ pin: '2468' });
    fake.state.failures = 5;
    fireEvent.change(await screen.findByLabelText('Mã PIN'), { target: { value: '1111' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mở album' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Thử lại sau 1[45] phút/);
    expect(screen.getByLabelText('Mã PIN')).toBeDisabled();
  });
});

describe('khai tên', () => {
  it('lần đầu vào: hiện hướng dẫn; "Xem trước đã" thì không hiện lại', async () => {
    setup({ quota: 30 }, { welcomed: false });
    const dialog = await screen.findByRole('dialog', { name: /Chào mừng/ });
    expect(dialog).toHaveTextContent('tối đa 30 ảnh');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xem trước đã' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(`proofing:welcomed:${TOKEN}`)).toBe('1');
  });

  it('khai tên ngay ở màn hướng dẫn', async () => {
    setup({}, { welcomed: false });
    const dialog = await screen.findByRole('dialog', { name: /Chào mừng/ });
    fireEvent.change(within(dialog).getByLabelText('Tên của bạn'), { target: { value: '  Mẹ  ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bắt đầu chọn ảnh' }));
    expect(await screen.findByText('Mẹ')).toBeInTheDocument();
    expect(screen.getByText(/Bạn là/)).toBeInTheDocument();
  });

  it('chưa khai tên mà bấm chọn: hỏi tên, khai xong thì tự chọn ảnh đó', async () => {
    const { fake } = setup();
    await screen.findByRole('heading', { name: 'Cưới Trang & Tín' });
    fireEvent.click(pickButton(2));
    expect(fake.callsTo('PUT', '/picks')).toHaveLength(0);
    await joinAs('Cô dâu');
    await waitFor(() => expect(pickButton(2)).toHaveAttribute('aria-pressed', 'true'));
    expect(fake.callsTo('PUT', `/picks/${photoId(2)}`)).toHaveLength(1);
  });

  it('đổi tên', async () => {
    const { fake } = setup();
    fake.state.choosers.push({ id: 'ch-1', displayName: 'Mẹ' });
    fake.state.me = 'ch-1';
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi tên' }));
    const dialog = screen.getByRole('dialog', { name: 'Đổi tên hiển thị' });
    fireEvent.change(within(dialog).getByLabelText('Tên của bạn'), { target: { value: 'Mẹ Trang' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Mẹ Trang')).toBeInTheDocument();
  });
});

describe('chọn ảnh', () => {
  async function asChooser(opts: FakeOptions = {}) {
    const ctx = setup(opts);
    ctx.fake.state.choosers.push({ id: 'ch-me', displayName: 'Tôi' });
    ctx.fake.state.me = 'ch-me';
    await screen.findByText('Tôi');
    return ctx;
  }

  it('bấm chọn thấy ngay khi server chưa trả lời, số đếm tăng; bấm lại thì bỏ chọn', async () => {
    const { fake } = await asChooser({ quota: 10 });
    const release = fake.holdNext('PUT /picks');
    fireEvent.click(pickButton(1));
    await waitFor(() => expect(pickButton(1)).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(fake.state.picks.get(photoId(1))?.size).toBe(0);
    release();
    await waitFor(() => expect(fake.state.picks.get(photoId(1))?.size).toBe(1));

    fireEvent.click(pickButton(1));
    await waitFor(() => expect(pickButton(1)).toHaveAttribute('aria-pressed', 'false'));
    await waitFor(() => expect(fake.callsTo('DELETE', '/picks')).toHaveLength(1));
  });

  it('server từ chối (người khác vừa chọn hết slot): hoàn tác và báo lỗi', async () => {
    const { fake } = await asChooser({ quota: 10 });
    fake.failNext('PUT /picks', 409, 'Album đã chọn đủ 10 ảnh');
    fireEvent.click(pickButton(3));
    expect(await screen.findByRole('alert')).toHaveTextContent('Album đã chọn đủ 10 ảnh');
    expect(pickButton(3)).toHaveAttribute('aria-pressed', 'false');
  });

  it('đủ quota: chặn ngay ở máy, không gọi server; vẫn chọn được ảnh người khác đã chọn', async () => {
    const { fake } = await asChooser({
      quota: 1,
      choosers: [{ id: 'ch-mom', displayName: 'Mẹ' }],
      picks: { [photoId(1)]: ['ch-mom'] },
    });
    fireEvent.click(pickButton(2));
    expect(await screen.findByRole('alert')).toHaveTextContent('Đã chọn đủ 1 ảnh');
    expect(fake.callsTo('PUT', '/picks')).toHaveLength(0);

    fireEvent.click(pickButton(1));
    await waitFor(() => expect(fake.callsTo('PUT', `/picks/${photoId(1)}`)).toHaveLength(1));
  });

  it('hiện tên người khác đã chọn trên ảnh', async () => {
    await asChooser({ choosers: [{ id: 'ch-mom', displayName: 'Mẹ' }], picks: { [photoId(2)]: ['ch-mom'] } });
    expect(screen.getByTitle('Mẹ đã chọn')).toBeInTheDocument();
  });

  it('lọc Chưa chọn / Tôi chọn', async () => {
    await asChooser({ choosers: [{ id: 'ch-mom', displayName: 'Mẹ' }], picks: { [photoId(2)]: ['ch-mom'] } });
    fireEvent.click(pickButton(4));
    await waitFor(() => expect(pickButton(4)).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(screen.getByRole('button', { name: /^Chưa chọn/ }));
    expect(screen.getAllByRole('button', { name: /^Xem ảnh/ }).map((b) => b.getAttribute('aria-label'))).toEqual([
      'Xem ảnh IMG_0001.jpg',
      'Xem ảnh IMG_0003.jpg',
    ]);
    fireEvent.click(screen.getByRole('button', { name: /^Tôi chọn/ }));
    expect(screen.getAllByRole('button', { name: /^Xem ảnh/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /^Có góp ý/ }));
    expect(screen.getByText('Không có ảnh nào khớp bộ lọc.')).toBeInTheDocument();
  });

  it('nhiều thư mục thì lọc được theo thư mục', async () => {
    await asChooser({ folders: [{ id: 'f1', name: 'Lễ' }, { id: 'f2', name: 'Tiệc' }] });
    fireEvent.change(screen.getByLabelText('Thư mục'), { target: { value: 'f2' } });
    expect(screen.getAllByRole('button', { name: /^Xem ảnh/ }).map((b) => b.getAttribute('aria-label'))).toEqual([
      'Xem ảnh IMG_0002.jpg',
      'Xem ảnh IMG_0004.jpg',
    ]);
  });
});

describe('chốt', () => {
  it('chưa chọn ảnh nào thì nút Chốt bị khoá', async () => {
    setup();
    expect(await screen.findByRole('button', { name: 'Chốt' })).toBeDisabled();
  });

  it('xác nhận trước khi chốt, nhắc số ảnh còn được chọn; chốt xong thì khoá album', async () => {
    const { fake } = setup({ quota: 5 });
    fake.state.choosers.push({ id: 'ch-me', displayName: 'Tôi' });
    fake.state.me = 'ch-me';
    await screen.findByText('Tôi');
    fireEvent.click(pickButton(1));
    fireEvent.click(pickButton(2));
    await waitFor(() => expect(fake.callsTo('PUT', '/picks')).toHaveLength(2));

    fireEvent.click(screen.getByRole('button', { name: 'Chốt' }));
    const dialog = screen.getByRole('dialog', { name: 'Chốt 2 ảnh?' });
    expect(dialog).toHaveTextContent('còn được chọn thêm 3 ảnh');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xem lại' }));
    expect(fake.callsTo('POST', '/submit')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Chốt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chốt và gửi studio' }));
    expect(await screen.findByText(/Đã chốt 2 ảnh/)).toBeInTheDocument();
    await waitFor(() => expect(pickButton(1)).toBeDisabled());
    expect(screen.getByText(/Đã chốt danh sách ảnh/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chốt' })).not.toBeInTheDocument();
  });
});

describe('trạng thái album', () => {
  it('quá hạn: báo hết hạn, không chọn được, ẩn ô chọn của ảnh chưa chọn', async () => {
    setup({ closedReason: 'deadline-passed' });
    expect(await screen.findByText(/Đã hết hạn chọn ảnh/)).toBeInTheDocument();
    expect(pickButton(1)).toBeDisabled();
    expect(screen.getByText('Đã khoá')).toBeInTheDocument();
  });

  it('còn hạn: hiện đếm ngược', async () => {
    const deadline = new Date(Date.now() + 3 * 86_400_000 + 2 * 3_600_000 + 60_000).toISOString();
    setup({ selectionDeadline: deadline });
    expect(await screen.findByText(/Còn 3 ngày 2 giờ để chọn ảnh/)).toBeInTheDocument();
  });
});

describe('xem ảnh lớn', () => {
  async function openFirst(opts: FakeOptions = {}) {
    const ctx = setup(opts);
    ctx.fake.state.choosers.push({ id: 'ch-me', displayName: 'Tôi' });
    ctx.fake.state.me = 'ch-me';
    await screen.findByText('Tôi');
    fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    return { ...ctx, viewer: await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' }) };
  }

  it('mở theo URL ?photo=, phím ←/→ chuyển ảnh, Esc đóng và bỏ ?photo', async () => {
    const { router } = await openFirst();
    expect(router.state.location.search).toBe(`?photo=${photoId(1)}`);
    expect(screen.getByText('1/4')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByRole('dialog', { name: 'Ảnh IMG_0002.jpg' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
  });

  it('link mở thẳng một ảnh (vd gửi cho người nhà)', async () => {
    setup({}, { path: `/a/${TOKEN}?photo=${photoId(3)}` });
    expect(await screen.findByRole('dialog', { name: 'Ảnh IMG_0003.jpg' })).toBeInTheDocument();
  });

  it('phím Space chọn ảnh đang xem; gõ trong ô góp ý thì không', async () => {
    const { viewer, fake } = await openFirst();
    fireEvent.keyDown(window, { key: ' ' });
    await waitFor(() => expect(within(viewer).getByRole('button', { name: /Đã chọn/ })).toBeInTheDocument());
    fireEvent.keyDown(within(viewer).getByLabelText('Nội dung góp ý'), { key: ' ' });
    await waitFor(() => expect(fake.callsTo('PUT', '/picks')).toHaveLength(1));
    expect(fake.callsTo('DELETE', '/picks')).toHaveLength(0);
  });

  describe('chạm đúp để thả tim', () => {
    afterEach(() => vi.restoreAllMocks());

    it('double-click vào ảnh: thả tim; double-click lần nữa không bỏ tim', async () => {
      const { viewer, fake } = await openFirst();
      fireEvent.doubleClick(within(viewer).getByRole('img', { name: 'IMG_0001.jpg' }));
      await waitFor(() => expect(within(viewer).getByRole('button', { name: /Đã chọn/ })).toBeInTheDocument());
      expect(fake.callsTo('PUT', '/picks')).toHaveLength(1);

      // Qua khỏi khoảng chống bắn trùng để chắc là lần double-click sau bị bỏ qua vì đã có tim, không phải vì quá nhanh.
      const later = Date.now() + 1000;
      vi.spyOn(Date, 'now').mockReturnValue(later);
      fireEvent.doubleClick(within(viewer).getByRole('img', { name: 'IMG_0001.jpg' }));
      expect(fake.callsTo('DELETE', '/picks')).toHaveLength(0);
      expect(fake.callsTo('PUT', '/picks')).toHaveLength(1);
    });

    it('chạm đúp bằng ngón tay: thả tim một lần dù trình duyệt bắn thêm dblclick', async () => {
      const { viewer, fake } = await openFirst();
      const img = within(viewer).getByRole('img', { name: 'IMG_0001.jpg' });
      for (let i = 0; i < 2; i++) {
        fireEvent.pointerDown(img, { pointerType: 'touch', clientX: 100, clientY: 100 });
        fireEvent.pointerUp(img, { pointerType: 'touch', clientX: 102, clientY: 101 });
      }
      await waitFor(() => expect(fake.callsTo('PUT', '/picks')).toHaveLength(1));
      fireEvent.doubleClick(img);
      await waitFor(() => expect(within(viewer).getByRole('button', { name: /Đã chọn/ })).toBeInTheDocument());
      expect(fake.callsTo('PUT', '/picks')).toHaveLength(1);
      expect(fake.callsTo('DELETE', '/picks')).toHaveLength(0);
    });

    it('chạm 2 lần ở 2 chỗ xa nhau thì không phải chạm đúp', async () => {
      const { viewer, fake } = await openFirst();
      const img = within(viewer).getByRole('img', { name: 'IMG_0001.jpg' });
      fireEvent.pointerDown(img, { pointerType: 'touch', clientX: 10, clientY: 10 });
      fireEvent.pointerUp(img, { pointerType: 'touch', clientX: 10, clientY: 10 });
      fireEvent.pointerDown(img, { pointerType: 'touch', clientX: 200, clientY: 200 });
      fireEvent.pointerUp(img, { pointerType: 'touch', clientX: 200, clientY: 200 });
      expect(fake.callsTo('PUT', '/picks')).toHaveLength(0);
    });

    it('bấm nhanh 2 lần nút Ảnh sau không thả tim', async () => {
      const { viewer, fake } = await openFirst();
      fireEvent.doubleClick(within(viewer).getByRole('button', { name: 'Ảnh sau' }));
      expect(fake.callsTo('PUT', '/picks')).toHaveLength(0);
    });

    it('đang vẽ thì double-click không thả tim', async () => {
      const { viewer, fake } = await openFirst();
      fireEvent.click(within(viewer).getByRole('button', { name: 'Vẽ lên ảnh' }));
      fireEvent.doubleClick(within(viewer).getByRole('img', { name: 'IMG_0001.jpg' }));
      expect(fake.callsTo('PUT', '/picks')).toHaveLength(0);
    });

    it('album đã khoá: double-click không thả tim', async () => {
      const { fake } = setup({ closedReason: 'submitted' });
      fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
      const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
      fireEvent.doubleClick(within(viewer).getByRole('img', { name: 'IMG_0001.jpg' }));
      expect(fake.callsTo('PUT', '/picks')).toHaveLength(0);
    });
  });

  it('đang lọc Chưa chọn, chọn ảnh trong lightbox: ảnh không biến mất, vẫn chuyển tiếp được', async () => {
    const ctx = setup();
    ctx.fake.state.choosers.push({ id: 'ch-me', displayName: 'Tôi' });
    ctx.fake.state.me = 'ch-me';
    await screen.findByText('Tôi');
    fireEvent.click(screen.getByRole('button', { name: /^Chưa chọn/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    fireEvent.keyDown(window, { key: ' ' });
    await waitFor(() => expect(ctx.fake.callsTo('PUT', '/picks')).toHaveLength(1));
    expect(screen.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByRole('dialog', { name: 'Ảnh IMG_0002.jpg' })).toBeInTheDocument();
  });

  it('Esc chỉ đóng lớp trên cùng: đang vẽ thì Esc thoát vẽ, Esc lần nữa mới đóng ảnh', async () => {
    const { viewer } = await openFirst();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Vẽ lên ảnh' }));
    expect(within(viewer).getByRole('img', { name: 'Vùng vẽ ghi chú lên ảnh' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(within(viewer).queryByRole('img', { name: 'Vùng vẽ ghi chú lên ảnh' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Esc khi hộp khai tên mở trên lightbox chỉ đóng hộp đó', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    fireEvent.click(within(viewer).getByRole('button', { name: /Chọn ảnh/ }));
    expect(await screen.findByRole('dialog', { name: /Bạn là ai/ })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Bạn là ai/ })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' })).toBeInTheDocument();
  });

  it('góp ý chữ + tag hiện trong danh sách và tăng số góp ý; xoá được góp ý của mình', async () => {
    const { viewer, fake } = await openFirst({ tagPresets: ['Làm mịn da', 'Xoá phông'] });
    expect(await within(viewer).findByText('Chưa có góp ý cho ảnh này.')).toBeInTheDocument();
    const send = within(viewer).getByRole('button', { name: 'Gửi góp ý' });
    expect(send).toBeDisabled();

    fireEvent.click(within(viewer).getByRole('button', { name: 'Xoá phông' }));
    fireEvent.change(within(viewer).getByLabelText('Nội dung góp ý'), { target: { value: '  Sáng hơn chút  ' } });
    fireEvent.click(send);
    expect(await within(viewer).findByText('Sáng hơn chút')).toBeInTheDocument();
    expect(fake.callsTo('POST', '/photos')[0]?.body).toEqual({ body: 'Sáng hơn chút', tags: ['Xoá phông'] });
    expect(within(viewer).getByLabelText('Nội dung góp ý')).toHaveValue('');

    fireEvent.click(within(viewer).getByRole('button', { name: 'Xoá' }));
    expect(await within(viewer).findByText('Chưa có góp ý cho ảnh này.')).toBeInTheDocument();
  });

  it('chưa khai tên mà gửi góp ý: hỏi tên trước', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    fireEvent.change(within(viewer).getByLabelText('Nội dung góp ý'), { target: { value: 'abc' } });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Gửi góp ý' }));
    expect(await screen.findByRole('dialog', { name: /Bạn là ai/ })).toBeInTheDocument();
  });

  it('album đã khoá: chỉ đọc góp ý, không có nút chọn và ô góp ý', async () => {
    setup({ closedReason: 'submitted' });
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    expect(within(viewer).getByText(/không thêm góp ý được/)).toBeInTheDocument();
    expect(within(viewer).queryByRole('button', { name: /Chọn ảnh/ })).not.toBeInTheDocument();
  });
});

describe('poll đồng bộ', () => {
  it('lỗi mạng khi poll vẫn giữ album đang xem', async () => {
    const { fake, queryClient } = setup();
    await screen.findByRole('heading', { name: 'Cưới Trang & Tín' });
    fake.fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await act(() => queryClient.refetchQueries());
    expect(screen.getByRole('heading', { name: 'Cưới Trang & Tín' })).toBeInTheDocument();
  });

  it('studio đổi PIN giữa chừng: lần poll sau đưa về màn nhập PIN', async () => {
    const { fake, queryClient } = setup();
    await screen.findByRole('heading', { name: 'Cưới Trang & Tín' });
    fake.state.pinOk = false;
    await act(() => queryClient.refetchQueries());
    expect(await screen.findByLabelText('Mã PIN')).toBeInTheDocument();
  });
});

describe('album đã giao ảnh chỉnh sửa', () => {
  it('hiện thông báo đã giao và nhãn Đã sửa đúng ảnh có bản sửa', async () => {
    setup({ delivered: true });
    expect(await screen.findByText(/đã giao ảnh chỉnh sửa/)).toBeInTheDocument();
    expect(screen.getAllByText('Đã sửa')).toHaveLength(1);
  });

  it('mở ảnh có bản sửa: thấy thanh so sánh trước/sau; ảnh chưa sửa thì không', async () => {
    setup({ delivered: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    expect(within(viewer).getByRole('slider')).toBeInTheDocument();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Ảnh sau' }));
    const next = await screen.findByRole('dialog', { name: 'Ảnh IMG_0002.jpg' });
    expect(within(next).queryByRole('slider')).not.toBeInTheDocument();
  });

  it('tải ảnh có lựa chọn tải bản chỉnh sửa', async () => {
    setup({ delivered: true });
    fireEvent.click(await screen.findByRole('button', { name: /Tải ảnh/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Tải ảnh về máy' });
    const link = within(dialog).getByRole('link', { name: /Ảnh đã chỉnh sửa/ });
    expect(link.getAttribute('href')).toContain('size=edited');
  });

  it('album chưa giao: không có lựa chọn tải bản chỉnh sửa', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /Tải ảnh/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Tải ảnh về máy' });
    expect(within(dialog).queryByRole('link', { name: /Ảnh đã chỉnh sửa/ })).not.toBeInTheDocument();
  });
});

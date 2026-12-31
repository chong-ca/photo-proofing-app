import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createFakeApi, photoId, TOKEN, type FakeOptions } from '../test/fake-public-api';
import { renderApp } from '../test/render-app';
import { downloadReminderKey } from './AlbumDownloadReminder';
import { ALBUM_GUIDE_SEEN_KEY } from './AlbumGuide';
import { PHOTO_GUIDE_SEEN_KEY } from './PhotoGuide';

function setup(opts: FakeOptions = {}, { path = `/a/${TOKEN}`, skipDownloadReminder = true, skipGuide = true, skipPhotoGuide = true } = {}) {
  if (skipGuide) localStorage.setItem(ALBUM_GUIDE_SEEN_KEY, '1');
  if (skipPhotoGuide) localStorage.setItem(PHOTO_GUIDE_SEEN_KEY, '1');
  if (skipDownloadReminder) localStorage.setItem(downloadReminderKey(TOKEN), String(Date.now()));
  const fake = createFakeApi(opts);
  vi.stubGlobal('fetch', fake.fetchMock);
  const app = renderApp(path);
  return { fake, ...app };
}

async function joinAs(name: string) {
  const dialog = await screen.findByRole('dialog', { name: /Bạn là ai/ });
  fireEvent.change(within(dialog).getByLabelText('Tên của bạn'), { target: { value: name } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: /Bạn là ai/ })).not.toBeInTheDocument());
}

// Góp ý chỉ hiện khi bấm nút 💬 ở lightbox.
const openComments = (viewer: HTMLElement) => fireEvent.click(within(viewer).getByRole('button', { name: /^Góp ý/ }));

const pickButton = (n: number) => screen.getByRole('button', { name: new RegExp(`(Bỏ chọn|Chọn) IMG_000${n}`) });

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it('tắt hướng dẫn mặc định: khách mới vào thẳng album và xem/tải ảnh bình thường', async () => {
  vi.stubEnv('VITE_UI_GUIDES_ENABLED', 'false');
  localStorage.removeItem(ALBUM_GUIDE_SEEN_KEY);
  localStorage.removeItem(PHOTO_GUIDE_SEEN_KEY);
  localStorage.removeItem(downloadReminderKey(TOKEN));
  setup({}, { skipGuide: false, skipPhotoGuide: false, skipDownloadReminder: false });
  await screen.findByRole('heading', { name: 'Cưới Trang & Tín' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Hướng dẫn' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Xem lại nhắc nhở tải ảnh' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
  const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
  expect(within(viewer).queryByRole('button', { name: 'Hướng dẫn xem ảnh' })).not.toBeInTheDocument();
  expect(within(viewer).queryByRole('complementary', { name: 'Hướng dẫn thao tác trên ảnh' })).not.toBeInTheDocument();
  expect(within(viewer).getByRole('link', { name: 'Tải ảnh này' })).toBeInTheDocument();
  fireEvent.click(within(viewer).getByRole('button', { name: 'Đóng' }));
  fireEvent.click(screen.getByRole('button', { name: /^Tải ảnh$/ }));
  expect(await screen.findByRole('dialog', { name: 'Tải ảnh về máy' })).toBeInTheDocument();
});

describe('email theo album', () => {
  it('khai tên ngay khi đăng ký email cho album', async () => {
    const { fake } = setup({ emailNotificationsEnabled: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Nhận thông báo qua email' }));
    const signup = within(screen.getByRole('dialog', { name: 'Nhận thông báo cho album này' }));
    fireEvent.change(signup.getByLabelText('Tên hiển thị'), { target: { value: 'Cô dâu' } });
    fireEvent.change(signup.getByLabelText('Email'), { target: { value: 'Guest@test.vn' } });
    fireEvent.click(signup.getByRole('button', { name: 'Gửi email xác nhận' }));
    expect(await signup.findByRole('status')).toHaveTextContent('kiểm tra hộp thư để xác nhận');
    expect(fake.callsTo('POST', '/choosers')[0]?.body).toEqual({ displayName: 'Cô dâu' });
    expect(fake.callsTo('POST', '/email-subscription')[0]?.body).toEqual({ email: 'guest@test.vn' });
  });

  it('mở liên kết xác nhận chưa tự đăng ký cho tới khi khách bấm xác nhận', async () => {
    const token = `00000000-0000-4000-8000-000000000001.${'x'.repeat(43)}`;
    const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ albumPath: `/a/${TOKEN}` }))));
    vi.stubGlobal('fetch', fetchMock);
    renderApp(`/thong-bao-email#confirm=${token}`);
    const confirm = await screen.findByRole('button', { name: 'Xác nhận email' });
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    expect(await screen.findByRole('link', { name: 'Mở album' })).toHaveAttribute('href', `/a/${TOKEN}`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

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

describe('tour hướng dẫn khi mở album', () => {
  const firstStep = () => screen.findByRole('dialog', { name: 'Duyệt ảnh trong album' });

  beforeEach(() => { vi.stubEnv('VITE_UI_GUIDES_ENABLED', 'true'); localStorage.removeItem(ALBUM_GUIDE_SEEN_KEY); });

  it('tự mở lần đầu, chuyển bước, bỏ qua và mở xem lại từ đầu', async () => {
    const first = setup({}, { skipGuide: false });
    const intro = within(await firstStep());
    expect(intro.getByText('1/6')).toBeInTheDocument();
    fireEvent.click(intro.getByRole('button', { name: 'Tiếp theo' }));
    const pick = within(screen.getByRole('dialog', { name: 'Chọn ảnh bằng nút tim' }));
    fireEvent.click(pick.getByRole('button', { name: 'Tiếp theo' }));
    const detail = within(screen.getByRole('dialog', { name: 'Mở ảnh để xem chi tiết' }));
    fireEvent.click(detail.getByRole('button', { name: 'Quay lại' }));
    expect(screen.getByRole('dialog', { name: 'Chọn ảnh bằng nút tim' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    first.unmount();

    setup({}, { skipGuide: false });
    const trigger = await screen.findByRole('button', { name: 'Hướng dẫn' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(trigger);
    fireEvent.keyDown(await firstStep(), { key: 'Escape' });
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('chờ đóng nhắc tải ảnh trước khi bắt đầu tour', async () => {
    localStorage.removeItem(downloadReminderKey(TOKEN));
    setup({}, { skipGuide: false, skipDownloadReminder: false });
    const reminder = await screen.findByRole('dialog', { name: 'Nhắc tải ảnh về lưu' });
    expect(screen.queryAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(within(reminder).getByRole('button', { name: 'Đã hiểu' }));
    expect(await firstStep()).toBeInTheDocument();
  });

  it('link chỉ xem có hai bước và nhớ khi khách hoàn tất', async () => {
    setup({ closedReason: 'view-only', allowDownload: false }, { skipGuide: false });
    const intro = within(await firstStep());
    expect(intro.getByText('1/2')).toBeInTheDocument();
    fireEvent.click(intro.getByRole('button', { name: 'Tiếp theo' }));
    const share = within(screen.getByRole('dialog', { name: 'Chia sẻ album' }));
    fireEvent.click(share.getByRole('button', { name: 'Hoàn tất' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(ALBUM_GUIDE_SEEN_KEY)).toBe('1');
  });

  it('đi thẳng vào ảnh qua link sâu trước khi hiện tour', async () => {
    setup({}, { path: `/a/${TOKEN}?photo=${photoId(1)}`, skipGuide: false });
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    expect(screen.queryAllByRole('dialog')).toHaveLength(1);
    fireEvent.keyDown(viewer, { key: 'Escape' });
    expect(await firstStep()).toBeInTheDocument();
  });
});

describe('hướng dẫn trong màn xem ảnh', () => {
  beforeEach(() => { vi.stubEnv('VITE_UI_GUIDES_ENABLED', 'true'); localStorage.removeItem(PHOTO_GUIDE_SEEN_KEY); });

  async function openPhoto() {
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    return within(screen.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' }));
  }

  it('chờ lưu ảnh rồi hướng dẫn chuyển ảnh, góp ý, khoanh vùng, đánh dấu ảnh in và tải', async () => {
    const { fake } = setup({ gatePhotoCount: 1, tablePhotoCount: 1 }, { skipPhotoGuide: false });
    const viewer = await openPhoto();
    expect(viewer.getByRole('heading', { name: 'Chọn ảnh bằng nút tim' })).toBeInTheDocument();
    expect(viewer.getByText('chạm đúp', { exact: true })).toBeInTheDocument();
    const release = fake.holdNext('PUT /picks');
    fireEvent.click(viewer.getByRole('button', { name: 'Chọn ảnh' }));
    expect(screen.queryByRole('dialog', { name: /Bạn là ai/ })).not.toBeInTheDocument();
    await waitFor(() => expect(viewer.getByRole('button', { name: 'Đã chọn' })).toBeInTheDocument());
    expect(viewer.queryByRole('heading', { name: 'Xem ảnh trước hoặc ảnh tiếp theo' })).not.toBeInTheDocument();
    release();

    expect(await viewer.findByRole('heading', { name: 'Xem ảnh trước hoặc ảnh tiếp theo' })).toBeInTheDocument();
    expect(viewer.getByText('vuốt sang trái', { exact: true })).toBeInTheDocument();
    fireEvent.click(viewer.getByRole('button', { name: 'Ảnh sau' }));
    const nextPhoto = within(await screen.findByRole('dialog', { name: 'Ảnh IMG_0002.jpg' }));
    const guide = () => within(nextPhoto.getByRole('complementary', { name: 'Hướng dẫn thao tác trên ảnh' }));
    expect(guide().getByRole('heading', { name: 'Xem ảnh trước hoặc ảnh tiếp theo' })).toBeInTheDocument();

    const next = () => fireEvent.click(guide().getByRole('button', { name: 'Tiếp theo' }));
    next();
    const comment = nextPhoto.getByRole('button', { name: 'Góp ý (0)' });
    expect(comment).toHaveAccessibleDescription(/Mở góp ý trên ảnh/);
    fireEvent.click(comment);
    expect(nextPhoto.getByRole('region', { name: 'Góp ý cho ảnh' })).toBeInTheDocument();

    next();
    const draw = nextPhoto.getByRole('button', { name: 'Vẽ lên ảnh' });
    expect(draw).toHaveAccessibleDescription(/Khoanh vùng cần chỉnh/);
    fireEvent.click(draw);
    expect(nextPhoto.queryByRole('complementary', { name: 'Hướng dẫn thao tác trên ảnh' })).not.toBeInTheDocument();
    fireEvent.click(nextPhoto.getByRole('button', { name: 'Xong vẽ' }));
    next();
    expect(guide().getByText('Ảnh cổng hoặc Ảnh để bàn', { exact: true })).toBeInTheDocument();
    expect(nextPhoto.getByRole('button', { name: 'Ảnh cổng' })).toHaveAccessibleDescription(/Chọn ảnh in/);
    next();
    expect(nextPhoto.getByRole('link', { name: 'Tải ảnh này' })).toHaveAccessibleDescription(/Tải riêng ảnh này/);
    fireEvent.click(guide().getByRole('button', { name: 'Hoàn tất' }));
    expect(localStorage.getItem(PHOTO_GUIDE_SEEN_KEY)).toBe('1');
  });

  it('giữ bước chọn khi lưu lỗi, cho bỏ qua và mở lại', async () => {
    const { fake } = setup({ choosers: [{ id: 'me', displayName: 'Mai' }] }, { skipPhotoGuide: false });
    fake.state.me = 'me';
    fake.failNext('PUT /picks', 409, 'Chưa lưu được ảnh');
    const viewer = await openPhoto();
    fireEvent.click(viewer.getByRole('button', { name: 'Chọn ảnh' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Chưa lưu được ảnh');
    expect(viewer.getByRole('heading', { name: 'Chọn ảnh bằng nút tim' })).toBeInTheDocument();
    fireEvent.click(viewer.getByRole('button', { name: 'Bỏ qua' }));
    fireEvent.click(viewer.getByRole('button', { name: 'Đóng' }));
    const reopened = await openPhoto();
    expect(reopened.queryByRole('complementary', { name: 'Hướng dẫn thao tác trên ảnh' })).not.toBeInTheDocument();
    fireEvent.click(reopened.getByRole('button', { name: 'Hướng dẫn xem ảnh' }));
    expect(reopened.getByRole('heading', { name: 'Chọn ảnh bằng nút tim' })).toBeInTheDocument();
  });
});

describe('nhắc tải ảnh', () => {
  beforeEach(() => vi.stubEnv('VITE_UI_GUIDES_ENABLED', 'true'));
  const reminder = () => screen.findByRole('dialog', { name: 'Nhắc tải ảnh về lưu' });

  it('hiện ngay lần đầu, nhớ đủ 3 ngày và cho xem lại bằng nút chuông', async () => {
    const now = Date.parse('2026-12-12T03:00:00Z');
    const threeDays = 3 * 24 * 60 * 60 * 1000;
    vi.setSystemTime(now);
    localStorage.removeItem(downloadReminderKey(TOKEN));
    const first = setup({ storageExpiresAt: '2027-06-12T10:00:00Z', studio: { phone: '0901 234 567' } }, { skipDownloadReminder: false });
    const dialog = within(await reminder());
    expect(dialog.getByText(/17:00.*12\/06\/2027/)).toBeInTheDocument();
    expect(dialog.getByRole('link', { name: 'Gọi 0901 234 567' })).toHaveAttribute('href', 'tel:0901234567');
    fireEvent.click(dialog.getByRole('button', { name: 'Đã hiểu' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    first.unmount();

    vi.setSystemTime(now + threeDays - 1);
    const early = setup({}, { skipDownloadReminder: false });
    const bell = await screen.findByRole('button', { name: 'Xem lại nhắc nhở tải ảnh' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(bell);
    expect(await reminder()).toBeInTheDocument();
    early.unmount();

    vi.setSystemTime(now + threeDays);
    setup({}, { skipDownloadReminder: false });
    expect(await reminder()).toBeInTheDocument();
  });

  it('mở lựa chọn tải từ lời nhắc, rồi tiếp tục mở ảnh trong link', async () => {
    localStorage.removeItem(downloadReminderKey(TOKEN));
    setup({ delivered: true }, { path: `/a/${TOKEN}?photo=${photoId(1)}`, skipDownloadReminder: false });
    const dialog = await reminder();
    expect(screen.queryByRole('dialog', { name: 'Ảnh IMG_0001.jpg' })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tải ảnh ngay' }));
    const options = within(await screen.findByRole('dialog', { name: 'Tải ảnh về máy' }));
    expect(options.getByRole('link', { name: /Ảnh đã chỉnh sửa/ })).toHaveAttribute('href', expect.stringContaining('size=edited'));
    fireEvent.click(options.getByRole('button', { name: 'Đóng' }));
    expect(await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' })).toBeInTheDocument();
  });

  it('chỉ nhắc khi album cho phép tải', async () => {
    localStorage.removeItem(downloadReminderKey(TOKEN));
    setup({ allowDownload: false }, { skipDownloadReminder: false });
    await screen.findByRole('heading', { name: 'Cưới Trang & Tín' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xem lại nhắc nhở tải ảnh' })).not.toBeInTheDocument();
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
  it('khách mới vào thẳng album và xem ảnh trước khi khai tên', async () => {
    setup();
    const firstPhoto = await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(firstPhoto);
    expect(await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Bạn là ai/ })).not.toBeInTheDocument();
  });

  it('khách chưa khai tên thả tim nhiều ảnh: tạo một phiên, không hiện popup, có thể bỏ tim', async () => {
    const { fake } = setup();
    await screen.findByRole('heading', { name: 'Cưới Trang & Tín' });
    const release = fake.holdNext('POST /choosers');
    fireEvent.click(pickButton(2));
    fireEvent.click(pickButton(3));
    expect(screen.queryByRole('dialog', { name: /Bạn là ai/ })).not.toBeInTheDocument();
    release();
    await waitFor(() => expect(pickButton(2)).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(pickButton(3)).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(fake.state.picks.get(photoId(3))?.size).toBe(1));
    expect(fake.callsTo('POST', '/choosers')).toHaveLength(1);
    expect(fake.callsTo('POST', '/choosers')[0]?.body).toEqual({});
    expect(fake.state.choosers).toHaveLength(1);
    expect(fake.state.picks.get(photoId(2))?.has(fake.state.me!)).toBe(true);
    fireEvent.click(pickButton(2));
    await waitFor(() => expect(fake.state.picks.get(photoId(2))?.size).toBe(0));
    expect(screen.queryByRole('dialog', { name: /Bạn là ai/ })).not.toBeInTheDocument();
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
    expect(screen.getByTestId('flying-heart')).toBeInTheDocument();
    await waitFor(() => expect(pickButton(1)).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('button', { name: /^Đã chọn 1\/10 ảnh/ })).toHaveTextContent('1/10');
    expect(fake.state.picks.get(photoId(1))?.size).toBe(0);
    release();
    await waitFor(() => expect(fake.state.picks.get(photoId(1))?.size).toBe(1));

    fireEvent.click(pickButton(1));
    expect(screen.queryByTestId('flying-heart')).not.toBeInTheDocument();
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

  it('vượt quota vẫn chọn được (có gọi server), không báo lỗi', async () => {
    const { fake } = await asChooser({
      quota: 1,
      choosers: [{ id: 'ch-mom', displayName: 'Mẹ' }],
      picks: { [photoId(1)]: ['ch-mom'] },
    });
    fireEvent.click(pickButton(2));
    await waitFor(() => expect(fake.callsTo('PUT', `/picks/${photoId(2)}`)).toHaveLength(1));
    await waitFor(() => expect(pickButton(2)).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hiện số người khác đã chọn, không ghi tên trên ảnh', async () => {
    await asChooser({ choosers: [{ id: 'ch-mom', displayName: 'Mẹ' }], picks: { [photoId(2)]: ['ch-mom'] } });
    expect(screen.getByTitle('1 người đã chọn')).toHaveTextContent('1');
    expect(screen.queryByTitle('Mẹ đã chọn')).not.toBeInTheDocument();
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

  it('ẩn bộ lọc thư mục và vẫn hiện ảnh từ mọi thư mục', async () => {
    await asChooser({ folders: [{ id: 'f1', name: 'Lễ' }, { id: 'f2', name: 'Tiệc' }] });
    expect(screen.queryByRole('combobox', { name: 'Thư mục' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Xem ảnh/ }).map((b) => b.getAttribute('aria-label'))).toEqual([
      'Xem ảnh IMG_0001.jpg',
      'Xem ảnh IMG_0002.jpg',
      'Xem ảnh IMG_0003.jpg',
      'Xem ảnh IMG_0004.jpg',
    ]);
  });
});

describe('chốt', () => {
  it('hộp chốt gộp danh sách ảnh, xếp ảnh in trước và hiện số lượng theo loại', async () => {
    const { fake } = setup({
      quota: 2, gatePhotoCount: 1, tablePhotoCount: 2,
      choosers: [{ id: 'ch-me', displayName: 'Tôi' }],
      picks: { [photoId(1)]: ['ch-me'], [photoId(2)]: ['ch-me'] },
    });
    fake.state.me = 'ch-me';
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0003.jpg' }));
    const viewer = within(screen.getByRole('dialog', { name: 'Ảnh IMG_0003.jpg' }));
    const gate = viewer.getByRole('button', { name: 'Ảnh cổng' });
    const table = viewer.getByRole('button', { name: 'Ảnh để bàn' });
    fireEvent.click(gate);
    await waitFor(() => expect(gate).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(table).toBeEnabled());
    fireEvent.click(table);
    await waitFor(() => expect(table).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(viewer.getByRole('button', { name: 'Đóng' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Chốt' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Mình chốt ảnh và gửi studio nhé?' }));
    expect(dialog.getByText('Ảnh cổng: 1 · Ảnh để bàn: 1 · Ảnh thả tim: 2')).toBeInTheDocument();
    expect(dialog.getByRole('status')).toHaveTextContent('Còn thiếu 1 ảnh để bàn. Bạn vẫn có thể chốt danh sách.');
    expect(dialog.getAllByRole('heading')).toHaveLength(1);
    expect(dialog.queryByRole('button', { name: /Ảnh cổng|Ảnh để bàn/ })).not.toBeInTheDocument();
    const selected = within(dialog.getByRole('list', { name: 'Ảnh đã chọn' }));
    expect(selected.getAllByRole('figure').map((tile) => tile.getAttribute('aria-label'))).toEqual(['IMG_0003.jpg', 'IMG_0001.jpg', 'IMG_0002.jpg']);
    expect(selected.getByRole('figure', { name: 'IMG_0003.jpg' })).toHaveAccessibleDescription('Ảnh cổng Ảnh để bàn');
    expect(selected.getByRole('figure', { name: 'IMG_0001.jpg' })).toHaveAccessibleDescription('Đã thả tim');
    expect(fake.callsTo('POST', '/submit')).toHaveLength(0);
    fireEvent.click(dialog.getByRole('button', { name: 'Chốt và gửi studio' }));
    await screen.findByText(/Đã chốt 2 ảnh/);
    expect(fake.state.printSelection).toEqual({ gatePhotoIds: [photoId(3)], tablePhotoIds: [photoId(3)] });
    expect(fake.state.picks.get(photoId(3))?.size).toBe(0);
  });

  it('hiện nhãn trên ảnh và gom ảnh in vào một bộ lọc, giữ số lượt thả tim bằng 0', async () => {
    const { fake } = setup({ quota: 5, gatePhotoCount: 1, tablePhotoCount: 2 });
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = within(screen.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' }));
    fireEvent.click(viewer.getByRole('button', { name: 'Ảnh cổng' }));
    await joinAs('Cô dâu');
    await waitFor(() => expect(viewer.getByRole('button', { name: 'Ảnh cổng' })).toHaveAttribute('aria-pressed', 'true'));
    expect(viewer.getByRole('button', { name: 'Chọn ảnh' })).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => expect(viewer.getByRole('button', { name: 'Ảnh để bàn' })).toBeEnabled());
    fireEvent.click(viewer.getByRole('button', { name: 'Ảnh để bàn' }));
    await waitFor(() => expect(viewer.getByRole('button', { name: 'Ảnh để bàn' })).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(viewer.getByRole('button', { name: 'Đóng' }));
    expect(screen.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' })).toHaveAccessibleDescription('Ảnh cổng Ảnh để bàn');
    fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh IMG_0002.jpg' }));
    const second = within(screen.getByRole('dialog', { name: 'Ảnh IMG_0002.jpg' }));
    await waitFor(() => expect(second.getByRole('button', { name: 'Ảnh để bàn' })).toBeEnabled());
    fireEvent.click(second.getByRole('button', { name: 'Ảnh để bàn' }));
    await waitFor(() => expect(second.getByRole('button', { name: 'Ảnh để bàn' })).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(second.getByRole('button', { name: 'Đóng' }));
    const filters = within(screen.getByRole('group', { name: 'Lọc ảnh' }));
    expect(screen.getByRole('button', { name: 'Xem ảnh IMG_0002.jpg' })).toHaveAccessibleDescription('Ảnh để bàn');
    fireEvent.click(filters.getByRole('button', { name: 'Ảnh in 2' }));
    expect(screen.getAllByRole('button', { name: /^Xem ảnh/ }).map((button) => button.getAttribute('aria-label'))).toEqual([
      'Xem ảnh IMG_0001.jpg', 'Xem ảnh IMG_0002.jpg',
    ]);
    fireEvent.click(filters.getByRole('button', { name: 'Đã chọn 0' }));
    expect(screen.queryByRole('button', { name: /^Xem ảnh/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Đã chọn 0\/5 ảnh/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chốt' }));
    const confirm = within(await screen.findByRole('dialog', { name: 'Mình chốt ảnh và gửi studio nhé?' }));
    expect(confirm.getByText('Ảnh cổng: 1 · Ảnh để bàn: 2 · Ảnh thả tim: 0')).toBeInTheDocument();
    expect(confirm.getByRole('figure', { name: 'IMG_0001.jpg' })).toHaveAccessibleDescription('Ảnh cổng Ảnh để bàn');
    fireEvent.click(confirm.getByRole('button', { name: 'Chốt và gửi studio' }));
    await screen.findByText('Đã chốt ảnh in và gửi studio.');
    expect(fake.state.picks.get(photoId(1))?.size).toBe(0);
    fireEvent.click(filters.getByRole('button', { name: 'Ảnh in 2' }));
    expect(screen.getByRole('button', { name: 'Xem ảnh IMG_0002.jpg' })).toBeInTheDocument();
  });

  it('chưa chọn ảnh nào thì chưa có nút Chốt', async () => {
    setup({ quota: 5 });
    expect(await screen.findByRole('button', { name: /^Đã chọn 0\/5 ảnh/ })).toHaveTextContent('0/5');
    expect(screen.queryByRole('button', { name: 'Chốt' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chốt danh sách' })).not.toBeInTheDocument();
  });

  it('xác nhận số ảnh trước khi chốt; chốt xong thì khoá album', async () => {
    const { fake } = setup({ quota: 5 });
    fake.state.choosers.push({ id: 'ch-me', displayName: 'Tôi' });
    fake.state.me = 'ch-me';
    await screen.findByText('Tôi');
    fireEvent.click(pickButton(1));
    fireEvent.click(pickButton(2));
    await waitFor(() => expect(fake.callsTo('PUT', '/picks')).toHaveLength(2));

    fireEvent.click(screen.getByRole('button', { name: 'Chốt danh sách' }));
    const dialog = screen.getByRole('dialog', { name: 'Mình chốt ảnh và gửi studio nhé?' });
    const picked = within(dialog).getByRole('list', { name: 'Ảnh đã chọn' });
    expect(within(picked).getAllByRole('figure')).toHaveLength(2);
    expect(dialog).toHaveTextContent('Ảnh cổng: 0 · Ảnh để bàn: 0 · Ảnh thả tim: 2');
    expect(dialog).toHaveTextContent('Bạn còn được chọn thêm 3 ảnh nữa.');
    expect(dialog).toHaveTextContent('Sau khi chốt, cả nhà không thay đổi được nữa.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xem lại' }));
    expect(fake.callsTo('POST', '/submit')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Chốt danh sách' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chốt và gửi studio' }));
    expect(await screen.findByText(/Đã chốt 2 ảnh/)).toBeInTheDocument();
    await waitFor(() => expect(pickButton(1)).toBeDisabled());
    expect(screen.getByText(/Đã chốt danh sách ảnh/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chốt' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chốt danh sách' })).not.toBeInTheDocument();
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
    expect(within(viewer).getByTestId('flying-heart')).toBeInTheDocument();
    await waitFor(() => expect(within(viewer).getByRole('button', { name: /Đã chọn/ })).toBeInTheDocument());
    openComments(viewer);
    fireEvent.keyDown(within(viewer).getByLabelText('Nội dung góp ý'), { key: ' ' });
    await waitFor(() => expect(fake.callsTo('PUT', '/picks')).toHaveLength(1));
    expect(fake.callsTo('DELETE', '/picks')).toHaveLength(0);
  });

  describe('chạm đúp để thả tim', () => {
    afterEach(() => vi.restoreAllMocks());

    it('double-click vào ảnh: thả tim; double-click lần nữa không bỏ tim', async () => {
      const { viewer, fake } = await openFirst();
      fireEvent.doubleClick(within(viewer).getByRole('img', { name: 'IMG_0001.jpg' }));
      expect(within(viewer).getByTestId('flying-heart')).toBeInTheDocument();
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

    it('viewer nhận focus và khôi phục về ảnh khi đóng', async () => {
      const { viewer } = await openFirst();
      expect(viewer).toHaveAttribute('aria-modal', 'true');
      expect(viewer).toHaveFocus();
      fireEvent.click(within(viewer).getByRole('button', { name: 'Đóng' }));
      await waitFor(() => expect(viewer).not.toBeInTheDocument());
      const tile = screen.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' });
      tile.focus();
      fireEvent.click(tile);
      const reopened = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
      expect(reopened).toHaveFocus();
      fireEvent.click(within(reopened).getByRole('button', { name: 'Đóng' }));
      await waitFor(() => expect(tile).toHaveFocus());
    });

    it('kéo dọc và kéo chéo không chuyển ảnh hay vô tình thả tim', async () => {
      const { viewer, fake } = await openFirst();
      const img = within(viewer).getByRole('img', { name: 'IMG_0001.jpg' });
      for (let i = 0; i < 2; i++) {
        fireEvent.pointerDown(img, { pointerType: 'touch', clientX: 180, clientY: 100 });
        fireEvent.pointerMove(img, { pointerType: 'touch', clientX: 90, clientY: 230 });
        fireEvent.pointerUp(img, { pointerType: 'touch', clientX: 90, clientY: 230 });
      }
      expect(viewer).toHaveAttribute('aria-label', 'Ảnh IMG_0001.jpg');
      expect(fake.callsTo('PUT', '/picks')).toHaveLength(0);
      fireEvent.click(within(viewer).getByRole('button', { name: 'Phóng to' }));
      for (let i = 0; i < 2; i++) {
        fireEvent.pointerDown(img, { pointerType: 'touch', clientX: 180, clientY: 150 });
        fireEvent.pointerMove(img, { pointerType: 'touch', clientX: 100, clientY: 150 });
        fireEvent.pointerUp(img, { pointerType: 'touch', clientX: 100, clientY: 150 });
      }
      expect(fake.callsTo('PUT', '/picks')).toHaveLength(0);
    });

    it('bấm nhanh 2 lần nút Ảnh sau không thả tim', async () => {
      const { viewer, fake } = await openFirst();
      fireEvent.doubleClick(within(viewer).getByRole('button', { name: 'Ảnh sau' }));
      expect(fake.callsTo('PUT', '/picks')).toHaveLength(0);
    });

    it('đang vẽ thì double-click không thả tim', async () => {
      const { viewer, fake } = await openFirst();
      openComments(viewer);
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
    openComments(viewer);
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
    openComments(viewer);
    fireEvent.change(within(viewer).getByLabelText('Nội dung góp ý'), { target: { value: 'abc' } });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Gửi góp ý' }));
    expect(await screen.findByRole('dialog', { name: /Bạn là ai/ })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Bạn là ai/ })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' })).toBeInTheDocument();
  });

  it('góp ý chữ + tag hiện trong danh sách và tăng số góp ý; xoá được góp ý của mình', async () => {
    const { viewer, fake } = await openFirst({ tagPresets: ['Làm mịn da', 'Xoá phông'] });
    openComments(viewer);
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
    openComments(viewer);
    fireEvent.change(within(viewer).getByLabelText('Nội dung góp ý'), { target: { value: 'abc' } });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Gửi góp ý' }));
    expect(await screen.findByRole('dialog', { name: /Bạn là ai/ })).toBeInTheDocument();
  });

  it('album đã khoá: chỉ đọc góp ý, không có nút chọn và ô góp ý', async () => {
    setup({ closedReason: 'submitted' });
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    openComments(viewer);
    expect(within(viewer).getByText(/không thêm góp ý được/)).toBeInTheDocument();
    expect(within(viewer).queryByRole('button', { name: /Chọn ảnh/ })).not.toBeInTheDocument();
  });
});

describe('lightbox kiểu mạng xã hội', () => {
  async function openFirst(opts: FakeOptions = {}) {
    const ctx = setup(opts);
    ctx.fake.state.choosers.push({ id: 'ch-me', displayName: 'Tôi' });
    ctx.fake.state.me = 'ch-me';
    await screen.findByText('Tôi');
    fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    return { ...ctx, viewer: await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' }) };
  }
  const zoomLevel = (viewer: HTMLElement) => within(viewer).getByRole('button', { name: 'Về kích thước gốc' });

  it('góp ý ẩn cho tới khi bấm nút góp ý; nút đóng thì ẩn lại', async () => {
    const { viewer } = await openFirst();
    expect(within(viewer).queryByLabelText('Nội dung góp ý')).not.toBeInTheDocument();
    const toggle = within(viewer).getByRole('button', { name: /^Góp ý/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(viewer).getByLabelText('Nội dung góp ý')).toBeInTheDocument();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Đóng góp ý' }));
    expect(within(viewer).queryByLabelText('Nội dung góp ý')).not.toBeInTheDocument();
  });

  it('khung góp ý bám vùng nhìn thấy khi bàn phím di động mở rồi đóng', async () => {
    const viewport = Object.assign(new EventTarget(), { height: 700, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    const { viewer } = await openFirst();
    openComments(viewer);
    const composer = within(viewer).getByLabelText('Nội dung góp ý');
    composer.focus();

    viewport.height = 320;
    viewport.dispatchEvent(new Event('resize'));
    viewport.offsetTop = 110;
    viewport.dispatchEvent(new Event('scroll'));
    expect(viewer.style.getPropertyValue('--viewer-height')).toBe('320px');
    expect(viewer.style.getPropertyValue('--viewer-top')).toBe('110px');
    expect(composer).toHaveFocus();

    composer.blur();
    Object.assign(viewport, { height: 700, offsetTop: 0 });
    viewport.dispatchEvent(new Event('resize'));
    expect(viewer.style.getPropertyValue('--viewer-height')).toBe('700px');
    expect(viewer.style.getPropertyValue('--viewer-top')).toBe('0px');

    fireEvent.click(within(viewer).getByRole('button', { name: 'Đóng góp ý' }));
    viewport.dispatchEvent(new Event('resize'));
    expect(viewer.style.getPropertyValue('--viewer-height')).toBe('');
  });

  it('nút góp ý hiện số góp ý của ảnh', async () => {
    const { viewer } = await openFirst();
    openComments(viewer);
    fireEvent.change(within(viewer).getByLabelText('Nội dung góp ý'), { target: { value: 'Sáng hơn' } });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Gửi góp ý' }));
    expect(await within(viewer).findByRole('button', { name: 'Góp ý (1)' })).toBeInTheDocument();
  });

  it('cho tải ảnh: có link tải ở lưới và trong lightbox, trỏ tới API tải một ảnh', async () => {
    const { viewer } = await openFirst();
    const link = within(viewer).getByRole('link', { name: 'Tải ảnh này' });
    expect(link).toHaveAttribute('href', `/api/public/a/${TOKEN}/photos/${photoId(1)}/download`);
    expect(link).toHaveAttribute('download');
    expect(screen.getByRole('link', { name: 'Tải ảnh IMG_0002.jpg' })).toBeInTheDocument();
  });

  it('studio tắt tải ảnh: không có link tải nào', async () => {
    const { viewer } = await openFirst({ allowDownload: false });
    expect(within(viewer).queryByRole('link', { name: /Tải ảnh/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Tải ảnh IMG/ })).not.toBeInTheDocument();
  });

  it('không còn dòng "đã chọn" và chữ trên nút tim: nút tim chỉ là icon', async () => {
    const { viewer } = await openFirst({ choosers: [{ id: 'ch-mom', displayName: 'Mẹ' }], picks: { [photoId(1)]: ['ch-mom'] } });
    expect(within(viewer).queryByText(/đã chọn/)).not.toBeInTheDocument();
    expect(within(viewer).getByRole('button', { name: 'Chọn ảnh' })).toHaveTextContent('');
  });

  it('Enter gửi góp ý; Shift+Enter và Enter lúc đang gõ dấu (IME) thì không gửi', async () => {
    const { viewer, fake } = await openFirst();
    openComments(viewer);
    const box = within(viewer).getByLabelText('Nội dung góp ý');
    fireEvent.change(box, { target: { value: 'Sáng hơn' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
    expect(fake.callsTo('POST', '/photos')).toHaveLength(0);

    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await within(viewer).findByText('Sáng hơn')).toBeInTheDocument();
    expect(fake.callsTo('POST', '/photos')).toHaveLength(1);
  });

  it('Enter khi ô trống không gửi gì', async () => {
    const { viewer, fake } = await openFirst();
    openComments(viewer);
    fireEvent.keyDown(within(viewer).getByLabelText('Nội dung góp ý'), { key: 'Enter' });
    expect(fake.callsTo('POST', '/photos')).toHaveLength(0);
  });

  it('nút vẽ nằm ở hàng icon ngoài: bấm thì bật vẽ và mở luôn khung góp ý', async () => {
    const { viewer } = await openFirst();
    expect(within(viewer).queryByLabelText('Nội dung góp ý')).not.toBeInTheDocument();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Vẽ lên ảnh' }));
    expect(within(viewer).getByRole('img', { name: 'Vùng vẽ ghi chú lên ảnh' })).toBeInTheDocument();
    expect(within(viewer).getByLabelText('Nội dung góp ý')).toBeInTheDocument();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Xong vẽ' }));
    expect(within(viewer).queryByRole('img', { name: 'Vùng vẽ ghi chú lên ảnh' })).not.toBeInTheDocument();
  });

  it('album đã khoá: không có nút vẽ', async () => {
    setup({ closedReason: 'submitted' });
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    expect(within(viewer).queryByRole('button', { name: 'Vẽ lên ảnh' })).not.toBeInTheDocument();
  });

  it('chuyển ảnh: hiện ảnh nhỏ (đã có sẵn) trong lúc ảnh lớn đang tải để không nháy', async () => {
    const { viewer } = await openFirst();
    const placeholder = within(viewer).getByTestId('preview-placeholder');
    expect(placeholder).toHaveAttribute('src', '/thumb/1.webp');
    const big = within(viewer).getByRole('img', { name: 'IMG_0001.jpg' });
    expect(big).toHaveClass('opacity-0');
    fireEvent.load(big);
    expect(within(viewer).queryByTestId('preview-placeholder')).not.toBeInTheDocument();
    expect(big).toHaveClass('opacity-100');

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    const next = await screen.findByRole('dialog', { name: 'Ảnh IMG_0002.jpg' });
    expect(next).toBe(viewer);
    expect(within(next).getByTestId('preview-placeholder')).toHaveAttribute('src', '/thumb/2.webp');
  });

  it('mobile dùng bản 960 px và giữ bản đó hiển thị khi chờ ảnh zoom 1600 px', async () => {
    vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: query.startsWith('(width < 768px)') }));
    const { viewer } = await openFirst();
    const fit = within(viewer).getByRole('img', { name: 'IMG_0001.jpg' });
    expect(fit).toHaveAttribute('src', '/mobile-preview/1.webp');
    expect(within(viewer).queryByTestId('zoom-preview')).not.toBeInTheDocument();
    fireEvent.load(fit);
    fireEvent.click(within(viewer).getByRole('button', { name: 'Phóng to' }));
    const zoom = within(viewer).getByTestId('zoom-preview');
    expect(zoom).toHaveAttribute('src', '/preview/1.webp');
    expect(zoom).toHaveClass('opacity-0');
    expect(fit).toHaveClass('opacity-100');
    fireEvent.load(zoom);
    expect(zoom).toHaveClass('opacity-100');
    fireEvent.click(zoomLevel(viewer));
    expect(within(viewer).queryByTestId('zoom-preview')).not.toBeInTheDocument();
  });

  it.each([
    ['cho tải, ảnh 3000px: phóng bằng bản lớn', true, 3000, `/photos/${photoId(1)}/download`],
    ['không cho tải: chỉ phóng bản xem', false, 3000, null],
    ['ảnh cũ chưa thu nhỏ: không kéo cả file gốc về để phóng', true, 6000, null],
    ['ảnh nhỏ: bản xem đã đủ nét', true, 1200, null],
  ])('%s', async (_, allowDownload, width, expected) => {
    const { viewer } = await openFirst({ allowDownload, photoWidth: width });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Phóng to' }));
    if (expected) {
      const zoom = within(viewer).getByTestId('zoom-preview');
      expect(zoom.getAttribute('src')).toContain(expected);
      fireEvent.error(zoom);
      expect(zoom).toHaveAttribute('src', '/preview/1.webp');
    } else expect(within(viewer).queryByTestId('zoom-preview')).not.toBeInTheDocument();
  });

  it('mobile thử bản 1600 px nếu preview 960 px lỗi và giữ thumbnail tới khi load xong', async () => {
    vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: query.startsWith('(width < 768px)') }));
    const { viewer } = await openFirst();
    const fit = within(viewer).getByRole('img', { name: 'IMG_0001.jpg' });
    expect(fit).toHaveAttribute('src', '/mobile-preview/1.webp');
    fireEvent.error(fit);
    expect(fit).toHaveAttribute('src', '/preview/1.webp');
    expect(within(viewer).getByTestId('preview-placeholder')).toBeInTheDocument();
    fireEvent.load(fit);
    expect(fit).toHaveClass('opacity-100');
    expect(within(viewer).queryByTestId('preview-placeholder')).not.toBeInTheDocument();
  });

  it('nút + phóng to từng nấc, tối đa 400%; nút − và mức % đưa về 100%', async () => {
    const { viewer } = await openFirst();
    const zoomIn = within(viewer).getByRole('button', { name: 'Phóng to' });
    const zoomOut = within(viewer).getByRole('button', { name: 'Thu nhỏ' });
    expect(zoomOut).toBeDisabled();
    expect(zoomLevel(viewer)).toHaveTextContent('100%');

    fireEvent.click(zoomIn);
    expect(zoomLevel(viewer)).toHaveTextContent('150%');
    for (let i = 0; i < 5; i++) fireEvent.click(zoomIn);
    expect(zoomLevel(viewer)).toHaveTextContent('400%');
    expect(zoomIn).toBeDisabled();

    fireEvent.click(zoomOut);
    expect(zoomLevel(viewer)).toHaveTextContent('267%');
    fireEvent.click(zoomLevel(viewer));
    expect(zoomLevel(viewer)).toHaveTextContent('100%');
    expect(zoomOut).toBeDisabled();
  });

  it('cuộn chuột trên ảnh để phóng / thu', async () => {
    const { viewer } = await openFirst();
    const stage = within(viewer).getByTestId('zoom-layer').parentElement;
    if (!stage) throw new Error('thiếu khung ảnh');
    fireEvent.wheel(stage, { deltaY: -200 });
    expect(zoomLevel(viewer)).not.toHaveTextContent('100%');
    fireEvent.wheel(stage, { deltaY: 5000 });
    expect(zoomLevel(viewer)).toHaveTextContent('100%');
  });

  it('chưa phóng thì vuốt chuyển ảnh; đang phóng thì kéo không chuyển ảnh', async () => {
    const { viewer } = await openFirst();
    const img = within(viewer).getByRole('img', { name: 'IMG_0001.jpg' });
    fireEvent.click(within(viewer).getByRole('button', { name: 'Phóng to' }));
    fireEvent.pointerDown(img, { pointerType: 'touch', clientX: 300, clientY: 100 });
    fireEvent.pointerMove(img, { pointerType: 'touch', clientX: 100, clientY: 100 });
    fireEvent.pointerUp(img, { pointerType: 'touch', clientX: 100, clientY: 100 });
    expect(screen.getByRole('dialog', { name: 'Ảnh IMG_0001.jpg' })).toBeInTheDocument();

    fireEvent.click(zoomLevel(viewer));
    fireEvent.pointerDown(img, { pointerType: 'touch', clientX: 300, clientY: 100 });
    fireEvent.pointerUp(img, { pointerType: 'touch', clientX: 100, clientY: 100 });
    expect(await screen.findByRole('dialog', { name: 'Ảnh IMG_0002.jpg' })).toBeInTheDocument();
  });

  it('chuyển sang ảnh khác thì về 100%', async () => {
    const { viewer } = await openFirst();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Phóng to' }));
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    const next = await screen.findByRole('dialog', { name: 'Ảnh IMG_0002.jpg' });
    expect(zoomLevel(next)).toHaveTextContent('100%');
  });

  it('bật vẽ thì về 100% và ẩn nút phóng (nét vẽ phải khớp ảnh gốc)', async () => {
    const { viewer } = await openFirst();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Phóng to' }));
    openComments(viewer);
    fireEvent.click(within(viewer).getByRole('button', { name: 'Vẽ lên ảnh' }));
    expect(within(viewer).queryByRole('button', { name: 'Phóng to' })).not.toBeInTheDocument();
    expect(within(viewer).getByTestId('zoom-layer').style.transform).toContain('scale(1)');
  });

  it('ảnh có bản sửa (thanh so sánh) thì không có nút phóng', async () => {
    setup({ delivered: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    expect(within(viewer).queryByRole('button', { name: 'Phóng to' })).not.toBeInTheDocument();
  });
});

describe('pill số ảnh đã chọn', () => {
  async function asChooser(opts: FakeOptions) {
    const ctx = setup(opts);
    ctx.fake.state.choosers.push({ id: 'ch-me', displayName: 'Tôi' });
    ctx.fake.state.me = 'ch-me';
    await screen.findByText('Tôi');
    return ctx;
  }

  it('chưa đủ quota: chỉ có Chốt sớm ở thanh lọc; đủ quota thì pill hiện nút Chốt', async () => {
    const { fake } = await asChooser({ quota: 2 });
    fireEvent.click(pickButton(1));
    await waitFor(() => expect(fake.callsTo('PUT', '/picks')).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Chốt danh sách' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chốt' })).not.toBeInTheDocument();

    fireEvent.click(pickButton(2));
    await waitFor(() => expect(fake.callsTo('PUT', '/picks')).toHaveLength(2));
    fireEvent.click(await screen.findByRole('button', { name: 'Chốt' }));
    expect(screen.getByRole('dialog', { name: 'Mình chốt ảnh và gửi studio nhé?' })).toBeInTheDocument();
  });

  it('album không giới hạn: chọn ít nhất 1 ảnh là pill có nút Chốt', async () => {
    const { fake } = await asChooser({ quota: null });
    expect(screen.queryByRole('button', { name: 'Chốt' })).not.toBeInTheDocument();
    fireEvent.click(pickButton(1));
    await waitFor(() => expect(fake.callsTo('PUT', '/picks')).toHaveLength(1));
    expect(await screen.findByRole('button', { name: 'Chốt' })).toBeInTheDocument();
  });

  it('vượt quota: pill cảnh báo, nút Chốt bị khoá ở cả 2 chỗ; bỏ bớt thì chốt được', async () => {
    const { fake } = await asChooser({ quota: 2 });
    for (const n of [1, 2, 3]) fireEvent.click(pickButton(n));
    await waitFor(() => expect(fake.callsTo('PUT', '/picks')).toHaveLength(3));

    expect(await screen.findByText('Vượt 1 ảnh')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chốt danh sách' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Chốt' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Chốt danh sách' }));
    expect(screen.queryByRole('dialog', { name: /^Chốt/ })).not.toBeInTheDocument();

    fireEvent.click(pickButton(3));
    await waitFor(() => expect(fake.callsTo('DELETE', '/picks')).toHaveLength(1));
    expect(screen.queryByText('Vượt 1 ảnh')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chốt' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Chốt danh sách' }));
    expect(screen.getByRole('dialog', { name: 'Mình chốt ảnh và gửi studio nhé?' })).toBeInTheDocument();
  });

  it('pill đếm cả album; rê chuột vào thì hiện số ảnh của chính mình', async () => {
    const { fake } = await asChooser({ quota: 5, choosers: [{ id: 'ch-mom', displayName: 'Mẹ' }], picks: { [photoId(2)]: ['ch-mom'] } });
    fireEvent.click(pickButton(1));
    await waitFor(() => expect(fake.callsTo('PUT', '/picks')).toHaveLength(1));
    const counter = screen.getByRole('button', { name: /^Đã chọn 2\/5 ảnh/ });
    expect(counter).toHaveTextContent('2/5');
    fireEvent.mouseEnter(counter);
    expect(await screen.findByRole('status')).toHaveTextContent('Bạn đã chọn 1 ảnh');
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
    vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: query.startsWith('(width < 768px)') }));
    setup({ delivered: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh IMG_0001.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Ảnh IMG_0001.jpg' });
    expect(within(viewer).getByRole('slider')).toBeInTheDocument();
    expect(within(viewer).getByRole('img', { name: 'IMG_0001.jpg (ảnh gốc)' })).toHaveAttribute('src', '/mobile-preview/1.webp');
    expect(within(viewer).getByRole('img', { name: 'IMG_0001.jpg (bản chỉnh sửa)' })).toHaveAttribute('src', '/edited/mobile-preview/1.webp');
    expect(within(viewer).getAllByTestId('preview-placeholder').map((image) => image.getAttribute('src')))
      .toEqual(['/thumb/1.webp', '/edited/thumb/1.webp']);
    fireEvent.load(within(viewer).getByRole('img', { name: 'IMG_0001.jpg (ảnh gốc)' }));
    expect(within(viewer).getByTestId('preview-placeholder')).toHaveAttribute('src', '/edited/thumb/1.webp');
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

describe('nhận diện studio', () => {
  it('có logo và đủ liên hệ: logo ở ảnh bìa, footer có SĐT, email, website, địa chỉ', async () => {
    setup({
      studio: {
        name: 'Studio Ánh Dương',
        logoUrl: 'https://s3.test/logo.png',
        phone: '0901 234 567',
        email: 'lienhe@anhduong.vn',
        website: 'https://anhduong.vn/',
        address: '12 Lê Lợi, Q1',
      },
    });
    const footer = await screen.findByRole('contentinfo');
    const contacts = within(footer).getByRole('list', { name: 'Liên hệ studio' });
    expect(within(contacts).getByRole('link', { name: '0901 234 567' })).toHaveAttribute('href', 'tel:0901234567');
    expect(within(contacts).getByRole('link', { name: 'lienhe@anhduong.vn' })).toHaveAttribute('href', 'mailto:lienhe@anhduong.vn');
    const web = within(contacts).getByRole('link', { name: 'anhduong.vn' });
    expect(web).toHaveAttribute('href', 'https://anhduong.vn/');
    expect(web).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(footer).getByText('12 Lê Lợi, Q1')).toBeInTheDocument();
    expect(footer.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(4);
    expect(document.querySelectorAll('img[src="https://s3.test/logo.png"]')).toHaveLength(2);
  });

  it('chỉ có một vài mục: chỉ hiện mục có giá trị', async () => {
    setup({ studio: { email: 'lienhe@anhduong.vn' } });
    const footer = await screen.findByRole('contentinfo');
    expect(within(footer).getAllByRole('link')).toHaveLength(1);
  });

  it('không có thông tin liên hệ nào: không có footer, không có logo', async () => {
    setup();
    await screen.findByRole('heading', { name: 'Cưới Trang & Tín' });
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    expect(document.querySelector('header img[src*="logo"]')).toBeNull();
  });

  it('studio có màu chủ đạo: trang khách dùng màu đó, rời trang thì gỡ', async () => {
    const { fake, unmount } = setup({ quota: 1, studio: { primaryColor: '#facc15' } });
    fake.state.choosers.push({ id: 'ch-me', displayName: 'Tôi' });
    fake.state.me = 'ch-me';
    fake.state.picks.set(photoId(1), new Set(['ch-me']));
    await screen.findByRole('heading', { name: 'Cưới Trang & Tín' });
    const root = document.documentElement;
    const { style } = root;
    expect(style.getPropertyValue('--brand-primary')).toBe('#facc15');
    expect(style.getPropertyValue('--brand-on-primary')).toBe('#171717');
    expect(root).toHaveAttribute('data-theme-scope', 'album');

    const headerSubmit = screen.getByRole('button', { name: 'Chốt danh sách' });
    const stickySubmit = screen.getByRole('button', { name: 'Chốt' });
    expect(screen.queryByRole('button', { name: 'Xem lại nhắc nhở tải ảnh' })).not.toBeInTheDocument();
    for (const button of [headerSubmit, stickySubmit]) {
      expect(button).toHaveClass('bg-primary-fill', 'text-on-primary-fill', 'hover:bg-primary-fill-hover');
    }
    fireEvent.click(headerSubmit);
    const dialog = await screen.findByRole('dialog', { name: 'Mình chốt ảnh và gửi studio nhé?' });
    expect(within(dialog).getByRole('button', { name: 'Chốt và gửi studio' }))
      .toHaveClass('bg-primary-fill', 'text-on-primary-fill', 'hover:bg-primary-fill-hover');

    unmount();
    expect(style.getPropertyValue('--brand-primary')).toBe('');
    expect(root).not.toHaveAttribute('data-theme-scope');
  });
});

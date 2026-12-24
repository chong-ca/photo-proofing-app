import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { album, createFakeStudioApi, studioPhoto } from '../test/fake-studio-api';
import { renderApp } from '../test/render-app';

function setup(path = '/studio', albums: ReturnType<typeof album>[] = []) {
  const fake = createFakeStudioApi({ albums });
  vi.stubGlobal('fetch', fake.fetchMock);
  return { fake, ...renderApp(path) };
}

const guide = () => screen.getByRole('dialog');
const next = () => fireEvent.click(within(guide()).getByRole('button', { name: 'Tiếp theo' }));
const open = async () => {
  const button = await screen.findByRole('button', { name: 'Hướng dẫn Studio' });
  fireEvent.click(button);
  return button;
};

function finishTitles() {
  const titles = [];
  for (let i = 0; i < 12; i++) {
    titles.push(within(guide()).getByRole('heading').textContent);
    const finish = within(guide()).queryByRole('button', { name: 'Hoàn tất' });
    if (finish) {
      fireEvent.click(finish);
      return titles;
    }
    next();
  }
  throw new Error('Hướng dẫn không có bước kết thúc');
}

afterEach(() => vi.unstubAllEnvs());

it('tắt cờ hướng dẫn: Studio không hiển thị nút hoặc dialog guideline', async () => {
  vi.stubEnv('VITE_UI_GUIDES_ENABLED', 'false');
  setup();
  await screen.findByRole('link', { name: 'Tạo album' });
  expect(screen.queryByRole('button', { name: 'Hướng dẫn Studio' })).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

describe('Hướng dẫn Studio', () => {
  beforeEach(() => vi.stubEnv('VITE_UI_GUIDES_ENABLED', 'true'));
  it('không tự bật, highlight nút thật, cho chuyển bước, bỏ qua và mở lại', async () => {
    setup();
    const trigger = await screen.findByRole('button', { name: 'Hướng dẫn Studio' });
    const create = screen.getByRole('link', { name: 'Tạo album' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const rect = vi.spyOn(create, 'getBoundingClientRect').mockReturnValue(new DOMRect(700, 90, 140, 44));
    try {
      fireEvent.click(trigger);
      expect(guide()).toHaveAccessibleName('Tạo album cho khách');
      expect(guide()).toHaveTextContent('Hướng dẫn Studio · 1/4');
      expect(create.closest('[inert]')).not.toBeNull();
      await waitFor(() => expect(document.querySelector('[data-dialog-spotlight]')).toBeInTheDocument());
      next();
      expect(guide()).toHaveAccessibleName('Tìm và theo dõi album');
      fireEvent.click(within(guide()).getByRole('button', { name: 'Quay lại' }));
      expect(guide()).toHaveAccessibleName('Tạo album cho khách');
      fireEvent.click(within(guide()).getByRole('button', { name: 'Bỏ qua' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(create.closest('[inert]')).toBeNull();
      await waitFor(() => expect(trigger).toHaveFocus());
      fireEvent.click(trigger);
      expect(guide()).toHaveTextContent('1/4');
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    } finally {
      rect.mockRestore();
    }
  });

  it('highlight lại khi nút mục tiêu xuất hiện muộn', async () => {
    setup();
    const trigger = await screen.findByRole('button', { name: 'Hướng dẫn Studio' });
    const create = screen.getByRole('link', { name: 'Tạo album' });
    const target = create.parentElement!;
    const marker = document.createElement('span');
    marker.setAttribute('data-studio-guide', 'create');
    vi.spyOn(marker, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 90, 140, 44));
    fireEvent.click(trigger);
    expect(document.querySelector('[data-dialog-spotlight]')).not.toBeInTheDocument();
    target.append(marker);
    await waitFor(() => expect(document.querySelector('[data-dialog-spotlight]')).toBeInTheDocument());
    marker.remove();
    await waitFor(() => expect(document.querySelector('[data-dialog-spotlight]')).not.toBeInTheDocument());
  });

  it('album mới hướng dẫn upload và gửi khách, không tự gửi album', async () => {
    const { fake, router } = setup('/studio/albums/a1?tab=upload', [album('a1')]);
    await screen.findByRole('radiogroup', { name: 'Loại ảnh upload' });
    await open();
    expect(guide()).toHaveAccessibleName('Chọn loại ảnh upload');
    next();
    expect(guide()).toHaveAccessibleName('Đưa ảnh lên album');
    next();
    expect(guide()).toHaveAccessibleName('Gửi album cho khách');
    expect(guide()).toHaveTextContent('Upload ít nhất một ảnh');
    next();
    fireEvent.click(within(guide()).getByRole('button', { name: 'Hoàn tất' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fake.calls.filter(({ method }) => method !== 'GET')).toHaveLength(0);
    expect(router.state.location.search).toBe('?tab=upload');
    expect(screen.getByRole('button', { name: 'Gửi cho khách' })).toBeDisabled();
  });

  it.each([
    ['SUBMITTED', ['Xem ảnh khách chọn và góp ý', 'Xuất danh sách để chỉnh sửa', 'Chốt danh sách trước khi sửa', 'Điều chỉnh cài đặt album']],
    ['EDITING', ['Xem ảnh khách chọn và góp ý', 'Xuất danh sách để chỉnh sửa', 'Upload bản chỉnh sửa', 'Giao ảnh chỉnh sửa', 'Điều chỉnh cài đặt album']],
    ['DELIVERED', ['Kiểm tra ảnh đã giao', 'Chia sẻ link album', 'Xuất danh sách để chỉnh sửa', 'Điều chỉnh cài đặt album']],
  ] as const)('tuỳ chỉnh hướng dẫn theo trạng thái %s', async (status, titles) => {
    setup('/studio/albums/a1', [album('a1', { status, photos: [studioPhoto(1)] })]);
    await screen.findByRole('group', { name: 'Lọc ảnh' });
    await open();
    expect(finishTitles()).toEqual(titles);
  });

  it('album đã dọn ảnh không hướng dẫn upload hoặc giao ảnh', async () => {
    setup('/studio/albums/a1', [album('a1', { status: 'EDITING', photos: [studioPhoto(1)], storageCleanup: { state: 'in-progress' } })]);
    await screen.findByRole('region', { name: 'Trạng thái lưu trữ ảnh' });
    await open();
    expect(finishTitles()).toEqual(['Kiểm tra trạng thái lưu trữ', 'Xem ảnh khách chọn và góp ý', 'Xuất danh sách để chỉnh sửa', 'Điều chỉnh cài đặt album']);
  });

  it('đóng khi chuyển trang và không tự mở lại khi quay về; cài đặt có nội dung riêng', async () => {
    const { router } = setup();
    await open();
    await act(async () => { await router.navigate('/studio/settings'); });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await screen.findByRole('heading', { name: 'Cài đặt Studio' });
    await open();
    expect(finishTitles()).toEqual(['Thiết lập thương hiệu của Studio', 'Tạo gói chụp dùng lại', 'Chuẩn hoá góp ý của khách']);
    await act(async () => { await router.navigate(-1); });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

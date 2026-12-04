import { describe, expect, it } from 'vitest';
import type { PublicPhoto } from '@proofing/shared';
import { applyPhotoQuery, DEFAULT_QUERY } from './photo-filters';

function photo(id: string, over: Partial<PublicPhoto> = {}): PublicPhoto {
  return {
    id,
    folderId: 'f1',
    fileName: `${id}.jpg`,
    width: 10,
    height: 10,
    takenAt: null,
    kind: 'ORIGINAL',
    thumbUrl: '',
    previewUrl: '',
    pickedBy: [],
    commentCount: 0,
    edited: null,
    ...over,
  };
}
const ids = (list: PublicPhoto[]) => list.map((p) => p.id);

describe('applyPhotoQuery', () => {
  const photos = [
    photo('a', { pickedBy: ['me'], takenAt: '2026-05-01T10:00:00+07:00' }),
    photo('b', { pickedBy: ['mom'], commentCount: 2, takenAt: '2026-05-01T09:00:00+07:00' }),
    photo('c', { folderId: 'f2', takenAt: '2026-05-01T11:00:00+07:00' }),
    photo('d'),
  ];

  it.each([
    ['all', ['b', 'a', 'c', 'd']],
    ['picked', ['b', 'a']],
    ['mine', ['a']],
    ['unpicked', ['c', 'd']],
    ['commented', ['b']],
  ] as const)('lọc %s', (pick, expected) => {
    expect(ids(applyPhotoQuery(photos, { ...DEFAULT_QUERY, pick }, 'me'))).toEqual(expected);
  });

  it('chưa khai tên thì lọc "của tôi" ra rỗng', () => {
    expect(applyPhotoQuery(photos, { ...DEFAULT_QUERY, pick: 'mine' }, null)).toEqual([]);
  });

  it('lọc theo thư mục kết hợp lọc chọn', () => {
    expect(ids(applyPhotoQuery(photos, { ...DEFAULT_QUERY, folderId: 'f2' }, 'me'))).toEqual(['c']);
    expect(ids(applyPhotoQuery(photos, { pick: 'picked', folderId: 'f2', sort: 'taken' }, 'me'))).toEqual([]);
  });

  it('giờ chụp so theo thời điểm thật, không theo chuỗi (khác múi giờ)', () => {
    const list = [
      photo('vn', { takenAt: '2026-05-01T10:00:00+07:00' }), // 03:00Z
      photo('utc', { takenAt: '2026-05-01T02:00:00Z' }),
    ];
    expect(ids(applyPhotoQuery(list, DEFAULT_QUERY, null))).toEqual(['utc', 'vn']);
  });

  it('ảnh thiếu giờ chụp xếp cuối, cùng giờ thì theo tên', () => {
    const list = [
      photo('x', { fileName: 'IMG_10.jpg' }),
      photo('y', { fileName: 'IMG_2.jpg', takenAt: '2026-01-01T00:00:00Z' }),
      photo('z', { fileName: 'IMG_1.jpg', takenAt: '2026-01-01T00:00:00Z' }),
      photo('w', { fileName: 'IMG_9.jpg' }),
    ];
    expect(ids(applyPhotoQuery(list, DEFAULT_QUERY, null))).toEqual(['z', 'y', 'w', 'x']);
  });

  it('sắp theo tên dùng thứ tự số tự nhiên (IMG_2 trước IMG_10)', () => {
    const list = [photo('p', { fileName: 'IMG_10.jpg' }), photo('q', { fileName: 'img_2.jpg' })];
    expect(ids(applyPhotoQuery(list, { ...DEFAULT_QUERY, sort: 'name' }, null))).toEqual(['q', 'p']);
  });

  it('không làm thay đổi mảng gốc', () => {
    const copy = [...photos];
    applyPhotoQuery(photos, { ...DEFAULT_QUERY, sort: 'name' }, null);
    expect(photos).toEqual(copy);
  });
});

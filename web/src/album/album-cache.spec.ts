import { describe, expect, it } from 'vitest';
import type { PublicAlbum, PublicPhoto } from '@proofing/shared';
import { exceedsQuota, withPick } from './album-cache';

const photo = (id: string, pickedBy: string[] = []): PublicPhoto => ({
  id,
  folderId: 'f',
  fileName: `${id}.jpg`,
  width: 1,
  height: 1,
  takenAt: null,
  kind: 'ORIGINAL',
  thumbUrl: '',
  previewUrl: '',
  pickedBy,
  commentCount: 0,
  edited: null,
});

function album(photos: PublicPhoto[], quota: number | null): PublicAlbum {
  return {
    title: 't',
    studio: { name: 's', phone: null },
    status: 'SELECTING',
    quota,
    selectionDeadline: null,
    storageExpiresAt: null,
    allowDownload: true,
    coverUrl: null,
    pickedCount: photos.filter((p) => p.pickedBy.length > 0).length,
    selectionOpen: true,
    closedReason: null,
    folders: [],
    photos,
    tagPresets: [],
    choosers: [],
    me: { id: 'me', displayName: 'Tôi' },
  };
}

describe('withPick', () => {
  it('chọn thêm ảnh mới tăng pickedCount', () => {
    const next = withPick(album([photo('a'), photo('b')], null), 'a', 'me', true);
    expect(next.photos[0]?.pickedBy).toEqual(['me']);
    expect(next.pickedCount).toBe(1);
  });

  it('chọn trùng ảnh người khác đã chọn không tăng pickedCount', () => {
    const next = withPick(album([photo('a', ['mom'])], null), 'a', 'me', true);
    expect(next.photos[0]?.pickedBy).toEqual(['mom', 'me']);
    expect(next.pickedCount).toBe(1);
  });

  it('chọn lại ảnh mình đã chọn không nhân đôi', () => {
    const next = withPick(album([photo('a', ['me'])], null), 'a', 'me', true);
    expect(next.photos[0]?.pickedBy).toEqual(['me']);
  });

  it('bỏ chọn chỉ bỏ lượt của mình', () => {
    const next = withPick(album([photo('a', ['mom', 'me'])], null), 'a', 'me', false);
    expect(next.photos[0]?.pickedBy).toEqual(['mom']);
    expect(next.pickedCount).toBe(1);
  });

  it('không đổi object gốc', () => {
    const original = album([photo('a')], null);
    withPick(original, 'a', 'me', true);
    expect(original.photos[0]?.pickedBy).toEqual([]);
  });
});

describe('exceedsQuota', () => {
  const full = album([photo('a', ['me']), photo('b', ['mom']), photo('c')], 2);

  it('đủ quota thì chọn ảnh chưa ai chọn bị chặn', () => {
    expect(exceedsQuota(full, 'c')).toBe(true);
  });

  it('đủ quota vẫn chọn được ảnh người khác đã chọn', () => {
    expect(exceedsQuota(full, 'b')).toBe(false);
  });

  it('chưa đủ quota hoặc không có quota thì không chặn', () => {
    expect(exceedsQuota(album([photo('a', ['me']), photo('c')], 2), 'c')).toBe(false);
    expect(exceedsQuota({ ...full, quota: null }, 'c')).toBe(false);
  });
});

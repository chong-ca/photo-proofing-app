import { describe, expect, it } from 'vitest';
import { DEFAULT_COVER_POSITION } from '@trap-anh/shared';
import type { PublicAlbum, PublicPhoto } from '@trap-anh/shared';
import { overQuotaBy, withPick } from './album-cache';

const photo = (id: string, pickedBy: string[] = []): PublicPhoto => ({
  id,
  folderId: 'f',
  fileName: `${id}.jpg`,
  width: 1,
  height: 1,
  takenAt: null,
  createdAt: '2026-12-01T00:00:00Z',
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
    studio: { name: 's', phone: null, address: null, website: null, email: null, primaryColor: null, logoUrl: null },
    status: 'SELECTING',
    quota,
    selectionDeadline: null,
    storageExpiresAt: null,
    allowDownload: true,
    coverUrl: null,
    coverPosition: DEFAULT_COVER_POSITION,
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

describe('overQuotaBy', () => {
  it('số ảnh vượt quota, tính trên ảnh khác nhau của cả nhà', () => {
    expect(overQuotaBy(album([photo('a', ['me']), photo('b', ['mom', 'me']), photo('c', ['me'])], 2))).toBe(1);
  });

  it('vừa đủ hoặc chưa đủ quota thì 0', () => {
    expect(overQuotaBy(album([photo('a', ['me']), photo('b', ['mom'])], 2))).toBe(0);
    expect(overQuotaBy(album([photo('a', ['me']), photo('c')], 2))).toBe(0);
  });

  it('không có quota thì không bao giờ vượt', () => {
    expect(overQuotaBy(album([photo('a', ['me']), photo('b', ['me']), photo('c', ['me'])], null))).toBe(0);
  });
});

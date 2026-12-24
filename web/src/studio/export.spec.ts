import { describe, expect, it } from 'vitest';
import type { AlbumDetail, Comment, StudioPhoto } from '@trap-anh/shared';
import { buildExportRows, lightroomFilter, plainList, toCsv } from './export';

const photo = (id: string, fileName: string, over: Partial<StudioPhoto> = {}): StudioPhoto => ({
  id,
  folderId: 'f1',
  fileName,
  width: 1,
  height: 1,
  takenAt: null,
  createdAt: '2026-12-01T00:00:00Z',
  sizeBytes: 1,
  kind: 'ORIGINAL',
  thumbUrl: '',
  previewUrl: '',
  pickedBy: [],
  commentCount: 0,
  edited: null,
  ...over,
});

const album = {
  folders: [
    { id: 'f1', name: 'Lễ', sortOrder: 0 },
    { id: 'f2', name: 'Tiệc', sortOrder: 1 },
  ],
  choosers: [
    { id: 'c1', displayName: 'Cô dâu' },
    { id: 'c2', displayName: 'Mẹ' },
  ],
  photos: [
    photo('p1', 'IMG_0001.jpg', { pickedBy: ['c1', 'c2'], edited: { id: 'e1', fileName: 'IMG_0001.jpg', thumbUrl: '', previewUrl: '' } }),
    photo('p2', 'IMG_0002.jpg'),
    photo('p3', 'IMG_0001.jpg', { folderId: 'f2', pickedBy: ['c2'] }),
  ],
} as unknown as AlbumDetail;

const comment = (photoId: string, body: string | null, tags: string[] = [], name = 'Cô dâu'): Comment => ({
  id: Math.random().toString(),
  photoId,
  author: { kind: 'chooser', id: 'c1', name },
  body,
  tags,
  drawing: null,
  createdAt: '2026-12-03T00:00:00Z',
  mine: false,
});

describe('buildExportRows', () => {
  it('chỉ ảnh đã chọn, kèm thư mục, tên người chọn, góp ý', () => {
    const rows = buildExportRows(album, [comment('p1', 'Sáng hơn')], 'picked');
    expect(rows.map((r) => [r.fileName, r.folder, r.pickedBy, r.comments.length, r.hasEdited])).toEqual([
      ['IMG_0001.jpg', 'Lễ', ['Cô dâu', 'Mẹ'], 1, true],
      ['IMG_0001.jpg', 'Tiệc', ['Mẹ'], 0, false],
    ]);
  });

  it('scope all lấy cả ảnh chưa chọn', () => {
    expect(buildExportRows(album, [], 'all')).toHaveLength(3);
  });
});

describe('lightroomFilter / plainList', () => {
  const rows = buildExportRows(album, [], 'all');

  it('bỏ đuôi file và bỏ tên trùng giữa các thư mục', () => {
    expect(lightroomFilter(rows, false)).toBe('IMG_0001, IMG_0002');
    expect(plainList(rows, true)).toBe('IMG_0001.jpg\nIMG_0002.jpg');
  });

  it('danh sách rỗng ra chuỗi rỗng', () => {
    expect(lightroomFilter([], true)).toBe('');
  });
});

describe('toCsv', () => {
  it('có BOM, header, CRLF; gộp tag không trùng và nội dung góp ý', () => {
    const rows = buildExportRows(
      album,
      [comment('p1', 'Sáng hơn', ['Chỉnh sáng']), comment('p1', null, ['Chỉnh sáng', 'Xoá phông'], 'Mẹ')],
      'picked',
    );
    const csv = toCsv(rows);
    expect(csv.startsWith('﻿STT,Tên file,')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[1]).toBe('1,IMG_0001.jpg,Lễ,"Cô dâu, Mẹ",2,"Chỉnh sáng, Xoá phông",Cô dâu: Sáng hơn,Có');
    expect(lines.at(-1)).toBe('');
  });

  it('escape dấu nháy, dấu phẩy, xuống dòng trong góp ý', () => {
    const rows = buildExportRows(album, [comment('p3', 'Chỗ "này",\nsửa giúp')], 'picked');
    expect(toCsv(rows)).toContain('"Cô dâu: Chỗ ""này"",\nsửa giúp"');
  });

  it('chặn CSV injection: ô bắt đầu bằng = + - @ bị thêm dấu nháy đơn', () => {
    const evil: AlbumDetail = { ...album, choosers: [{ id: 'c1', displayName: '=HYPERLINK("x")' }] };
    const csv = toCsv(buildExportRows(evil, [], 'picked'));
    expect(csv).toContain(`"'=HYPERLINK(""x""), ?"`);
  });
});

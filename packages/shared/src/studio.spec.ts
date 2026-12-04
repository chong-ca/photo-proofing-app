import { describe, expect, it } from 'vitest';
import { tagPresetsSchema, updateStudioRequestSchema } from './studio.js';
import { finalizeUploadRequestSchema, presignUploadRequestSchema } from './upload.js';

describe('updateStudioRequestSchema', () => {
  it.each(['0901 234 567', '+84 90 123 4567', '(028) 3822-1234', '0901.234.567'])('nhận SĐT %s', (phone) => {
    expect(updateStudioRequestSchema.parse({ phone })).toEqual({ phone });
  });

  it.each(['abc', '123', '0901-234-567-890-123-456', '0901 234 56a', '-0901234567'])('từ chối SĐT %s', (phone) => {
    expect(updateStudioRequestSchema.safeParse({ phone }).success).toBe(false);
  });

  it('chuỗi rỗng hoặc null là xoá SĐT', () => {
    expect(updateStudioRequestSchema.parse({ phone: '' })).toEqual({ phone: null });
    expect(updateStudioRequestSchema.parse({ phone: null })).toEqual({ phone: null });
  });

  it('không gửi gì thì lỗi; tên rỗng thì lỗi', () => {
    expect(updateStudioRequestSchema.safeParse({}).success).toBe(false);
    expect(updateStudioRequestSchema.safeParse({ name: '  ' }).success).toBe(false);
  });
});

describe('tagPresetsSchema', () => {
  it('cắt khoảng trắng, giữ thứ tự; danh sách rỗng hợp lệ (xoá hết tag)', () => {
    expect(tagPresetsSchema.parse({ labels: [' Làm mịn da ', 'Xoá phông'] }).labels).toEqual(['Làm mịn da', 'Xoá phông']);
    expect(tagPresetsSchema.parse({ labels: [] }).labels).toEqual([]);
  });

  it('trùng tag (không phân biệt hoa thường) thì lỗi', () => {
    expect(tagPresetsSchema.safeParse({ labels: ['Xoá phông', 'xoá PHÔNG'] }).success).toBe(false);
  });

  it('quá 20 tag, tag rỗng hoặc dài quá 40 ký tự thì lỗi', () => {
    expect(tagPresetsSchema.safeParse({ labels: Array.from({ length: 21 }, (_, i) => `t${i}`) }).success).toBe(false);
    expect(tagPresetsSchema.safeParse({ labels: [' '] }).success).toBe(false);
    expect(tagPresetsSchema.safeParse({ labels: ['a'.repeat(41)] }).success).toBe(false);
  });
});

describe('upload kind', () => {
  const file = { fileName: 'IMG_1.jpg', contentType: 'image/jpeg', sizeBytes: 10 };
  const folderId = '01a23a44-2b90-764d-b1af-576d39ad87b0';

  it('mặc định là ảnh gốc và bắt buộc thư mục', () => {
    expect(presignUploadRequestSchema.safeParse({ files: [file] }).success).toBe(false);
    expect(presignUploadRequestSchema.parse({ folderId, files: [file] }).kind).toBe('ORIGINAL');
  });

  it('bản chỉnh sửa không bắt chọn thư mục', () => {
    expect(presignUploadRequestSchema.safeParse({ kind: 'EDITED', files: [file] }).success).toBe(true);
    expect(finalizeUploadRequestSchema.safeParse({ kind: 'EDITED', key: 'k', fileName: 'IMG_1.jpg' }).success).toBe(true);
  });

  it('kind lạ thì lỗi', () => {
    expect(finalizeUploadRequestSchema.safeParse({ kind: 'RAW', folderId, key: 'k', fileName: 'a.jpg' }).success).toBe(false);
  });
});

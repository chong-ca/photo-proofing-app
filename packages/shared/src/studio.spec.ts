import { describe, expect, it } from 'vitest';
import { presignLogoRequestSchema, tagPresetsSchema, updateStudioRequestSchema } from './studio.js';
import { createAlbumRequestSchema } from './album.js';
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

describe('updateStudioRequestSchema: thông tin liên hệ và màu', () => {
  it('website thiếu https:// thì tự thêm; giữ nguyên http/https', () => {
    expect(updateStudioRequestSchema.parse({ website: 'studio.vn' })).toEqual({ website: 'https://studio.vn' });
    expect(updateStudioRequestSchema.parse({ website: 'http://studio.vn/album' })).toEqual({ website: 'http://studio.vn/album' });
    expect(updateStudioRequestSchema.parse({ website: ' https://www.studio.vn ' })).toEqual({ website: 'https://www.studio.vn' });
  });

  it.each(['abc', 'ftp://studio.vn', 'javascript:alert(1)', 'https://', 'studio .vn'])('từ chối website %s', (website) => {
    expect(updateStudioRequestSchema.safeParse({ website }).success).toBe(false);
  });

  it('email hợp lệ; sai định dạng thì lỗi', () => {
    expect(updateStudioRequestSchema.parse({ email: ' lienhe@studio.vn ' })).toEqual({ email: 'lienhe@studio.vn' });
    expect(updateStudioRequestSchema.safeParse({ email: 'lienhe@' }).success).toBe(false);
    expect(updateStudioRequestSchema.safeParse({ email: 'khong-phai-email' }).success).toBe(false);
  });

  it('địa chỉ tối đa 255 ký tự', () => {
    expect(updateStudioRequestSchema.parse({ address: ' 12 Lê Lợi, Q1 ' })).toEqual({ address: '12 Lê Lợi, Q1' });
    expect(updateStudioRequestSchema.safeParse({ address: 'a'.repeat(256) }).success).toBe(false);
  });

  it('màu #rrggbb, chuyển về chữ thường; sai dạng thì lỗi', () => {
    expect(updateStudioRequestSchema.parse({ primaryColor: '#E11D48' })).toEqual({ primaryColor: '#e11d48' });
    for (const bad of ['e11d48', '#e11', '#e11d48ff', 'red', '#gggggg']) {
      expect(updateStudioRequestSchema.safeParse({ primaryColor: bad }).success).toBe(false);
    }
  });

  it('chuỗi rỗng hoặc null là xoá giá trị', () => {
    expect(updateStudioRequestSchema.parse({ address: '', website: '', email: '', primaryColor: '' })).toEqual({
      address: null,
      website: null,
      email: null,
      primaryColor: null,
    });
    expect(updateStudioRequestSchema.parse({ website: null, primaryColor: null })).toEqual({ website: null, primaryColor: null });
  });
});

describe('presignLogoRequestSchema', () => {
  it('nhận JPEG/PNG/WebP tới đúng 2MB', () => {
    expect(presignLogoRequestSchema.safeParse({ contentType: 'image/png', sizeBytes: 2 * 1024 * 1024 }).success).toBe(true);
  });

  it('từ chối file quá 2MB, rỗng hoặc sai định dạng', () => {
    expect(presignLogoRequestSchema.safeParse({ contentType: 'image/png', sizeBytes: 2 * 1024 * 1024 + 1 }).success).toBe(false);
    expect(presignLogoRequestSchema.safeParse({ contentType: 'image/png', sizeBytes: 0 }).success).toBe(false);
    expect(presignLogoRequestSchema.safeParse({ contentType: 'image/svg+xml', sizeBytes: 100 }).success).toBe(false);
  });
});

describe('createAlbumRequestSchema: hạn lưu trữ', () => {
  it('không gửi thì để server đặt mặc định; null là không hết hạn', () => {
    expect(createAlbumRequestSchema.parse({ code: 'A', title: 'B' }).storageExpiresAt).toBeUndefined();
    expect(createAlbumRequestSchema.parse({ code: 'A', title: 'B', storageExpiresAt: null }).storageExpiresAt).toBeNull();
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

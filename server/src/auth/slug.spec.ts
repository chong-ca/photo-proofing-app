import { describe, expect, it } from 'vitest';
import { slugify } from './slug.js';

describe('slugify', () => {
  it('bỏ dấu tiếng Việt, kể cả chữ đ', () => {
    expect(slugify('Đông Đô Wedding Studio')).toBe('dong-do-wedding-studio');
  });

  it('gộp ký tự đặc biệt liên tiếp và cắt gạch ở hai đầu', () => {
    expect(slugify('  @@Ảnh   cưới!!  ')).toBe('anh-cuoi');
  });

  it('cắt tối đa 40 ký tự và không để gạch ở cuối', () => {
    const slug = slugify('a'.repeat(39) + ' bbbb');
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith('-')).toBe(false);
  });

  it('tên chỉ có ký tự đặc biệt thì dùng "studio"', () => {
    expect(slugify('!!!')).toBe('studio');
    expect(slugify('📸')).toBe('studio');
  });
});

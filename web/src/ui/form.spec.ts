import { describe, expect, it } from 'vitest';
import { fieldErrors } from './form';

describe('fieldErrors', () => {
  it('lấy lỗi đầu tiên của mỗi field; lỗi không có path vào _form', () => {
    expect(
      fieldErrors([
        { path: ['code'], message: 'Cần nhập mã' },
        { path: ['code'], message: 'lỗi thứ hai' },
        { path: [], message: 'Không có thay đổi' },
      ]),
    ).toEqual({ code: 'Cần nhập mã', _form: 'Không có thay đổi' });
  });
});


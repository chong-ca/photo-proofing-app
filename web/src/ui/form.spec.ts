import { describe, expect, it } from 'vitest';
import { fieldErrors, fromLocalInput, toLocalInput } from './form';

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

describe('datetime-local', () => {
  it('đi và về giữ nguyên thời điểm (tới phút)', () => {
    const iso = new Date(2026, 11, 17, 20, 30).toISOString();
    expect(toLocalInput(iso)).toBe('2026-12-17T20:30');
    expect(fromLocalInput('2026-12-17T20:30')).toBe(iso);
  });

  it('rỗng ↔ null; chuỗi hỏng → null', () => {
    expect(toLocalInput(null)).toBe('');
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('không phải ngày')).toBeNull();
  });
});

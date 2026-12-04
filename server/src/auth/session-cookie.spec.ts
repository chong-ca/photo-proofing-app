import { describe, expect, it } from 'vitest';
import { readCookie } from './session-cookie.js';

describe('readCookie', () => {
  it('lấy đúng cookie theo tên giữa nhiều cookie', () => {
    expect(readCookie('a=1; proofing_session=abc.def; b=2', 'proofing_session')).toBe('abc.def');
  });

  it('không nhầm cookie có tên chứa tên cần tìm', () => {
    expect(readCookie('xproofing_session=bad', 'proofing_session')).toBeUndefined();
  });

  it('giải mã giá trị percent-encoded', () => {
    expect(readCookie('n=a%20b', 'n')).toBe('a b');
  });

  it('giá trị encode hỏng thì trả undefined, không throw', () => {
    expect(readCookie('n=%E0%A4%A', 'n')).toBeUndefined();
  });

  it('không có header hoặc không có cookie thì trả undefined', () => {
    expect(readCookie(undefined, 'n')).toBeUndefined();
    expect(readCookie('', 'n')).toBeUndefined();
    expect(readCookie('garbage', 'n')).toBeUndefined();
  });
});

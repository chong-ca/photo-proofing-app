import { describe, expect, it } from 'vitest';
import { PresignCache } from './presign-cache.js';

describe('PresignCache', () => {
  it('trả lại URL đã nhớ của cùng key trong cùng khung ký', () => {
    const cache = new PresignCache(10);
    cache.set(5, 'a', 'url-a');
    expect(cache.get(5, 'a')).toBe('url-a');
  });

  it('key chưa nhớ thì trả undefined', () => {
    const cache = new PresignCache(10);
    cache.set(5, 'a', 'url-a');
    expect(cache.get(5, 'b')).toBeUndefined();
  });

  it('sang khung ký mới thì bỏ hết URL cũ, kể cả khi đọc trước khi ghi', () => {
    const cache = new PresignCache(10);
    cache.set(5, 'a', 'url-a');
    expect(cache.get(6, 'a')).toBeUndefined();
    cache.set(6, 'b', 'url-b');
    expect(cache.get(6, 'b')).toBe('url-b');
    expect(cache.size).toBe(1);
  });

  it('đầy thì bỏ URL nhớ lâu nhất, không vượt quá giới hạn', () => {
    const cache = new PresignCache(2);
    cache.set(1, 'a', 'url-a');
    cache.set(1, 'b', 'url-b');
    cache.set(1, 'c', 'url-c');
    expect(cache.size).toBe(2);
    expect(cache.get(1, 'a')).toBeUndefined();
    expect(cache.get(1, 'b')).toBe('url-b');
    expect(cache.get(1, 'c')).toBe('url-c');
  });

  it('ghi lại key đã có không làm tăng số lượng', () => {
    const cache = new PresignCache(2);
    cache.set(1, 'a', 'url-1');
    cache.set(1, 'a', 'url-2');
    expect(cache.size).toBe(1);
    expect(cache.get(1, 'a')).toBe('url-2');
  });

  it('giới hạn 0: không nhớ gì', () => {
    const cache = new PresignCache(0);
    cache.set(1, 'a', 'url-a');
    expect(cache.size).toBe(0);
    expect(cache.get(1, 'a')).toBeUndefined();
  });
});

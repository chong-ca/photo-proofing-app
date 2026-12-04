import { afterEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { contrastRatio, isTooLight, onPrimaryColor, PRIMARY_PRESETS, useBrandColor } from './brand';

describe('contrastRatio', () => {
  it('đen trên trắng là 21, cùng màu là 1, không phụ thuộc thứ tự', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
  });
});

describe('onPrimaryColor', () => {
  it('nền đậm dùng chữ trắng', () => {
    expect(onPrimaryColor('#171717')).toBe('#ffffff');
    expect(onPrimaryColor('#1d4ed8')).toBe('#ffffff');
  });

  it('nền sáng dùng chữ đen', () => {
    expect(onPrimaryColor('#facc15')).toBe('#171717');
    expect(onPrimaryColor('#ffffff')).toBe('#171717');
    expect(onPrimaryColor('#a3e635')).toBe('#171717');
  });
});

describe('isTooLight', () => {
  it('màu nhạt bị cảnh báo, màu đậm thì không', () => {
    expect(isTooLight('#ffffff')).toBe(true);
    expect(isTooLight('#fde68a')).toBe(true);
    expect(isTooLight('#171717')).toBe(false);
  });

  it('mọi màu gợi ý đều đủ tương phản', () => {
    for (const p of PRIMARY_PRESETS) expect(isTooLight(p.hex), p.name).toBe(false);
  });
});

describe('useBrandColor', () => {
  const root = () => document.documentElement.style;
  afterEach(() => {
    root().removeProperty('--color-primary');
    root().removeProperty('--color-on-primary');
  });

  it('đặt biến CSS khi có màu; unmount thì gỡ', () => {
    const { unmount } = renderHook(() => useBrandColor('#facc15'));
    expect(root().getPropertyValue('--color-primary')).toBe('#facc15');
    expect(root().getPropertyValue('--color-on-primary')).toBe('#171717');
    unmount();
    expect(root().getPropertyValue('--color-primary')).toBe('');
  });

  it('null thì giữ màu mặc định của app', () => {
    renderHook(() => useBrandColor(null));
    expect(root().getPropertyValue('--color-primary')).toBe('');
  });

  it('đổi màu thì cập nhật theo', () => {
    const { rerender } = renderHook(({ hex }) => useBrandColor(hex), { initialProps: { hex: '#1d4ed8' } });
    rerender({ hex: '#e11d48' });
    expect(root().getPropertyValue('--color-primary')).toBe('#e11d48');
  });
});

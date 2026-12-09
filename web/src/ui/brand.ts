import { useEffect } from 'react';

export const DEFAULT_PRIMARY = '#a51e33';

/** Màu gợi ý trong Cài đặt: đều đủ tương phản trên nền trắng. */
export const PRIMARY_PRESETS = [
  { hex: DEFAULT_PRIMARY, name: 'Đỏ son (mặc định)' },
  { hex: '#171717', name: 'Đen' },
  { hex: '#e11d48', name: 'Hồng đậm' },
  { hex: '#c2410c', name: 'Cam đất' },
  { hex: '#a16207', name: 'Vàng đồng' },
  { hex: '#15803d', name: 'Xanh lá' },
  { hex: '#0f766e', name: 'Xanh ngọc' },
  { hex: '#1d4ed8', name: 'Xanh dương' },
  { hex: '#7e22ce', name: 'Tím' },
] as const;

const DARK_TEXT = '#171717';
const LIGHT_TEXT = '#ffffff';
/** WCAG cho thành phần giao diện (nút, viền focus) trên nền trắng. */
const MIN_UI_CONTRAST = 3;

function channels(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Độ sáng tương đối theo WCAG 2.x. */
export function luminance(hex: string): number {
  const linear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = channels(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Chữ trên nền màu chủ đạo: trắng hoặc đen, chọn cái đọc rõ hơn. */
export function onPrimaryColor(hex: string): string {
  return contrastRatio(hex, LIGHT_TEXT) >= contrastRatio(hex, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

/** Màu quá nhạt: nút, chip đang chọn, viền focus khó thấy trên nền trắng. */
export function isTooLight(hex: string): boolean {
  return contrastRatio(hex, '#ffffff') < MIN_UI_CONTRAST;
}

/** Áp màu chủ đạo của studio cho cả trang khi đang hiện; rời trang thì trả về màu mặc định. */
export function useBrandColor(hex: string | null | undefined): void {
  useEffect(() => {
    if (!hex) return;
    const root = document.documentElement.style;
    root.setProperty('--color-primary', hex);
    root.setProperty('--color-on-primary', onPrimaryColor(hex));
    return () => {
      root.removeProperty('--color-primary');
      root.removeProperty('--color-on-primary');
    };
  }, [hex]);
}

import { useLayoutEffect } from 'react';

export const DEFAULT_PRIMARY = '#a51e33';

/** Màu gợi ý trong Cài đặt: đều đủ tương phản trên nền trắng. */
export const PRIMARY_PRESETS = [
  { hex: DEFAULT_PRIMARY, name: 'Đỏ son (mặc định)', pastel: { hex: '#f4a9a9', name: 'Đỏ pastel' } },
  { hex: '#171717', name: 'Đen', pastel: { hex: '#d4d4d8', name: 'Xám pastel' } },
  { hex: '#e11d48', name: 'Hồng đậm', pastel: { hex: '#f9b7d0', name: 'Hồng pastel' } },
  { hex: '#c2410c', name: 'Cam đất', pastel: { hex: '#ffc5a6', name: 'Cam pastel' } },
  { hex: '#a16207', name: 'Vàng đồng', pastel: { hex: '#f9e29c', name: 'Vàng pastel' } },
  { hex: '#15803d', name: 'Xanh lá', pastel: { hex: '#b8e3b0', name: 'Xanh lá pastel' } },
  { hex: '#0f766e', name: 'Xanh ngọc', pastel: { hex: '#a9e0d9', name: 'Xanh ngọc pastel' } },
  { hex: '#1d4ed8', name: 'Xanh dương', pastel: { hex: '#b2ccfa', name: 'Xanh dương pastel' } },
  { hex: '#7e22ce', name: 'Tím', pastel: { hex: '#d5baf2', name: 'Tím pastel' } },
] as const;

export const PASTEL_PRESETS = PRIMARY_PRESETS.map(({ pastel }) => pastel);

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
  useLayoutEffect(() => {
    if (!hex) return;
    const root = document.documentElement.style;
    root.setProperty('--brand-primary', hex);
    root.setProperty('--brand-on-primary', onPrimaryColor(hex));
    return () => {
      root.removeProperty('--brand-primary');
      root.removeProperty('--brand-on-primary');
    };
  }, [hex]);
}

import { z } from 'zod';

export const albumPackageColorSchema = z.string().regex(/^#[0-9a-f]{6}$/);
export type AlbumPackageColor = z.infer<typeof albumPackageColorSchema>;

export const ALBUM_PACKAGE_PALETTE = [
  { color: '#fce6ef', accent: '#b94f79' }, // Hồng phấn
  { color: '#dceffc', accent: '#317bab' }, // Xanh da trời
  { color: '#fff2c8', accent: '#a07610' }, // Vàng kem
  { color: '#eee5fb', accent: '#8a5db5' }, // Tím oải hương
  { color: '#daf3e7', accent: '#3d8664' }, // Xanh bạc hà
  { color: '#ffe8d4', accent: '#ba6e34' }, // Cam đào
  { color: '#d7f2f1', accent: '#2e827f' }, // Xanh ngọc
  { color: '#ebf3d2', accent: '#6b821f' }, // Xanh chanh
  { color: '#fbe2dc', accent: '#b34f43' }, // San hô
  { color: '#e4e8ff', accent: '#5664ae' }, // Xanh chàm
] as const;

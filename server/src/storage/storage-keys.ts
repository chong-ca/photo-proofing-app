export const MOBILE_PREVIEW_WIDTH = 960;
export const THUMB_WIDTHS = [480, MOBILE_PREVIEW_WIDTH, 1600] as const;
const DISPLAY_SUFFIX = '-display.jpg';
export type ThumbWidth = (typeof THUMB_WIDTHS)[number];

export function albumPrefix(albumId: string): string {
  return `albums/${albumId}/`;
}

export function originalsPrefix(albumId: string): string {
  return `${albumPrefix(albumId)}originals/`;
}

export function editedPrefix(albumId: string): string {
  return `${albumPrefix(albumId)}edited/`;
}

/** Key của bản 3000px mà server tạo từ file upload quá lớn hoặc HEIC. Suy ra được từ key upload để lượt gọi lại tìm đúng ảnh. */
export function displayKey(uploadKey: string): string {
  return `${uploadKey.replace(/\.[^./]+$/, '')}${DISPLAY_SUFFIX}`;
}

export function isDisplayKey(key: string): boolean {
  return key.endsWith(DISPLAY_SUFFIX);
}

export function thumbKey(albumId: string, photoId: string, width: ThumbWidth): string {
  return `${albumPrefix(albumId)}thumbs/${photoId}-${width}.webp`;
}

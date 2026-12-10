export const MOBILE_PREVIEW_WIDTH = 960;
export const THUMB_WIDTHS = [480, MOBILE_PREVIEW_WIDTH, 1600] as const;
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

export function thumbKey(albumId: string, photoId: string, width: ThumbWidth): string {
  return `${albumPrefix(albumId)}thumbs/${photoId}-${width}.webp`;
}

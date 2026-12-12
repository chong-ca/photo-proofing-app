import type { PrintMark, PublicAlbum, PublicPhoto } from '@trap-anh/shared';

export const printOptions = [
  { kind: 'gate', flag: 'gatePrint', limit: 'gatePhotoCount', label: 'Ảnh cổng' },
  { kind: 'table', flag: 'tablePrint', limit: 'tablePhotoCount', label: 'Ảnh để bàn' },
] as const satisfies readonly {
  kind: PrintMark['kind'];
  flag: keyof PublicAlbum['photos'][number];
  limit: keyof PublicAlbum;
  label: string;
}[];

export function isPrintPhoto(photo: Pick<PublicPhoto, 'gatePrint' | 'tablePrint'>): boolean {
  return printOptions.some(({ flag }) => photo[flag] === true);
}

export function albumPrintOptions(album: PublicAlbum) {
  return printOptions.map((option) => ({
    ...option,
    maximum: album[option.limit] ?? 0,
    count: album.photos.filter((photo) => photo[option.flag]).length,
  })).filter(({ maximum, count }) => maximum > 0 || count > 0);
}

import type { PublicAlbum } from '@trap-anh/shared';
import { isPrintPhoto } from './print-photos';

/** Cập nhật lạc quan: ghi lượt chọn/bỏ của `meId` vào bản album đang hiển thị, trước khi server trả lời. */
export function withPick(album: PublicAlbum, photoId: string, meId: string, picked: boolean): PublicAlbum {
  const photos = album.photos.map((p) => {
    if (p.id !== photoId) return p;
    const others = p.pickedBy.filter((id) => id !== meId);
    return { ...p, pickedBy: picked ? [...others, meId] : others };
  });
  return { ...album, photos, pickedCount: photos.filter((p) => p.pickedBy.length > 0).length };
}

export function hasPrintPicks(album: PublicAlbum): boolean {
  return album.photos.some(isPrintPhoto);
}

/** Số ảnh vượt gói. Khách được chọn vượt để cân nhắc, nhưng phải bỏ bớt về đúng gói mới chốt được. */
export function overQuotaBy(album: Pick<PublicAlbum, 'quota' | 'pickedCount'>): number {
  if (album.quota === null) return 0;
  return Math.max(0, album.pickedCount - album.quota);
}

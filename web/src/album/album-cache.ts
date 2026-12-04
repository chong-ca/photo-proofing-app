import type { PublicAlbum } from '@proofing/shared';

/** Cập nhật lạc quan: ghi lượt chọn/bỏ của `meId` vào bản album đang hiển thị, trước khi server trả lời. */
export function withPick(album: PublicAlbum, photoId: string, meId: string, picked: boolean): PublicAlbum {
  const photos = album.photos.map((p) => {
    if (p.id !== photoId) return p;
    const others = p.pickedBy.filter((id) => id !== meId);
    return { ...p, pickedBy: picked ? [...others, meId] : others };
  });
  return { ...album, photos, pickedCount: photos.filter((p) => p.pickedBy.length > 0).length };
}

/**
 * Chặn sớm ở client khi chắc chắn vượt quota (server vẫn kiểm lại): ảnh chưa ai chọn mà đã đủ số ảnh.
 * Ảnh người khác đã chọn thì chọn thêm không tốn slot.
 */
export function exceedsQuota(album: PublicAlbum, photoId: string): boolean {
  if (album.quota === null) return false;
  const photo = album.photos.find((p) => p.id === photoId);
  if (!photo || photo.pickedBy.length > 0) return false;
  return album.pickedCount >= album.quota;
}

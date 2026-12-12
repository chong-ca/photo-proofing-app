import type { StudioPhoto } from '@trap-anh/shared';
import { btn } from '../ui/button';
import { Dialog } from '../ui/Dialog';
import { CheckIcon, CloseIcon } from '../ui/icons';

interface AlbumCoverPickerProps {
  photos: StudioPhoto[];
  coverPhotoId: string | null;
  onSelect: (photoId: string) => void;
  onClose: () => void;
}

export function AlbumCoverPicker({ photos, coverPhotoId, onSelect, onClose }: AlbumCoverPickerProps) {
  const available = photos.filter((photo) => photo.thumbUrl && photo.previewUrl);

  return (
    <Dialog open title="Chọn ảnh bìa" onClose={onClose}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm text-neutral-600">
          {available.length > 0 ? 'Chọn một ảnh gốc trong album.' : 'Thêm ảnh gốc vào album để chọn ảnh bìa.'}
        </p>
        <button type="button" className={btn.secondary} onClick={onClose}><CloseIcon width={16} height={16} /> Đóng</button>
      </div>
      {available.length > 0 && (
        <ul className="grid max-h-[55dvh] grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3">
          {available.map((photo) => {
            const current = coverPhotoId === photo.id;
            return (
              <li key={photo.id} className="min-w-0">
                <button
                  type="button"
                  aria-label={`Chọn ${photo.fileName} làm ảnh bìa`}
                  aria-pressed={current}
                  title={photo.fileName}
                  className={`relative w-full overflow-hidden rounded-photo text-left ring-1 ring-inset ${current ? 'ring-primary' : 'ring-neutral-200 hover:ring-primary'}`}
                  disabled={current}
                  onClick={() => onSelect(photo.id)}
                >
                  <img src={photo.thumbUrl ?? undefined} alt="" loading="lazy" className="aspect-square w-full bg-neutral-100 object-cover" />
                  {current && <CheckIcon className="absolute right-1.5 top-1.5 rounded-full bg-surface p-0.5 text-primary" />}
                  <span className="block truncate px-2 py-1.5 text-xs">{photo.fileName}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}

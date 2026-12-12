import { useId, useState } from 'react';
import type { PublicAlbum, PublicPhoto } from '@trap-anh/shared';
import { btn } from '../ui/button';
import { Dialog } from '../ui/Dialog';
import { HeartIcon } from '../ui/icons';
import { PrintBadge } from '../ui/photo/TileBadges';
import { albumPrintOptions, isPrintPhoto, printOptions } from './print-photos';

const PHOTO_PAGE_SIZE = 24;

function SelectedPhotoList({ photos }: { photos: PublicPhoto[] }) {
  const listId = useId();
  const [visibleCount, setVisibleCount] = useState(PHOTO_PAGE_SIZE);

  return (
    <>
      <ul aria-label="Ảnh đã chọn" className="grid max-h-[40dvh] grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-4">
        {photos.slice(0, visibleCount).map((photo) => {
          const heartId = photo.pickedBy.length > 0 ? `${listId}-${photo.id}-heart` : undefined;
          const printLabels = printOptions.filter(({ flag }) => photo[flag]).map(({ kind, label }) => ({
            kind, label, id: `${listId}-${photo.id}-${kind}`,
          }));
          const descriptionIds = printLabels.map(({ id }) => id);
          if (heartId) descriptionIds.push(heartId);
          return (
            <li key={photo.id} className="min-w-0">
              <figure
                aria-label={photo.fileName}
                aria-describedby={descriptionIds.join(' ')}
                className="overflow-hidden rounded-photo border border-neutral-200"
              >
                <div className="relative aspect-square bg-neutral-100">
                  <img src={photo.thumbUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                  {heartId && (
                    <span className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-surface/95 text-rose-700 shadow-sm">
                      <HeartIcon filled width={14} height={14} aria-hidden="true" />
                      <span id={heartId} className="sr-only">Đã thả tim</span>
                    </span>
                  )}
                  {printLabels.length > 0 && (
                    <div className="absolute bottom-1 left-1 flex flex-col items-start gap-0.5">
                      {printLabels.map(({ kind, label, id }) => <PrintBadge id={id} key={kind} kind={kind} label={label} />)}
                    </div>
                  )}
                </div>
                <figcaption className="truncate px-2 py-1.5 text-xs text-neutral-700">{photo.fileName}</figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
      {visibleCount < photos.length && (
        <button type="button" className={btn.secondary} onClick={() => setVisibleCount((count) => count + PHOTO_PAGE_SIZE)}>Xem thêm ảnh</button>
      )}
    </>
  );
}

export function SubmitAlbumDialog({ album, picking, printing, submitting, onConfirm, onCancel }: {
  album: PublicAlbum;
  picking: boolean;
  printing: boolean;
  submitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const options = albumPrintOptions(album);
  const selectedPhotos = [
    ...album.photos.filter(isPrintPhoto),
    ...album.photos.filter((photo) => photo.pickedBy.length > 0 && !isPrintPhoto(photo)),
  ];
  const over = options.some((option) => option.count > option.maximum);
  const missing = options.flatMap(({ count, label, maximum }) => {
    return count < maximum ? [`${maximum - count} ${label.toLowerCase()}`] : [];
  });
  const remaining = album.quota === null ? 0 : Math.max(0, album.quota - album.pickedCount);
  const gateCount = options.find(({ kind }) => kind === 'gate')?.count ?? 0;
  const tableCount = options.find(({ kind }) => kind === 'table')?.count ?? 0;
  const empty = selectedPhotos.length === 0;

  return (
    <Dialog open title="Mình chốt ảnh và gửi studio nhé?" onClose={onCancel} locked={submitting} wide={!empty}>
      <p className="mb-4 text-sm text-neutral-700 tabular-nums">
        Ảnh cổng: {gateCount} · Ảnh để bàn: {tableCount} · Ảnh thả tim: {album.pickedCount}
      </p>
      {!empty && <div className="space-y-3"><SelectedPhotoList photos={selectedPhotos} /></div>}
      <div className="mt-4 flex flex-col gap-2 text-sm text-neutral-700">
        {over ? (
          <p role="status" className="rounded-panel bg-amber-50 px-3 py-2 text-sm text-amber-900">Quay lại album và bỏ bớt ảnh in ở loại vượt số lượng để chốt.</p>
        ) : missing.length > 0 && (
          <p role="status" className="rounded-panel bg-amber-50 px-3 py-2 text-sm text-amber-900">Còn thiếu {missing.join(' và ')}. Bạn vẫn có thể chốt danh sách.</p>
        )}
        {remaining > 0 && (
          <p className="rounded-panel bg-amber-50 px-4 py-3 text-amber-900">Bạn còn được chọn thêm {remaining} ảnh nữa.</p>
        )}
        {album.choosers.length > 1 && <p>Danh sách gồm ảnh của cả {album.choosers.length} người đã chọn.</p>}
        <p>Sau khi chốt, cả nhà không thay đổi được nữa. Muốn sửa phải nhờ {album.studio.name} mở lại.</p>
      </div>
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className={btn.secondary} onClick={onCancel} disabled={submitting}>Xem lại</button>
        <button type="button" className={btn.primary} onClick={onConfirm} disabled={picking || printing || submitting || over || empty}>
          {submitting ? 'Đang chốt…' : picking || printing ? 'Đang lưu lượt chọn…' : 'Chốt và gửi studio'}
        </button>
      </div>
    </Dialog>
  );
}

import { useEffect, useRef, useState } from 'react';
import { editedNameStems, uploadNameStem, type AlbumDetail, type StudioPhoto } from '@trap-anh/shared';
import { btn, input } from '../ui/button';
import { Dialog } from '../ui/Dialog';
import { CheckIcon, ImageIcon, UploadIcon } from '../ui/icons';
import { IMAGE_PICKER_ACCEPT, type UploadItem } from './upload-queue';
import { suggestSimilarPhotos, type PhotoFingerprintCache } from './photo-similarity';

export function EditedMatchDialog({ album, item, fingerprints, onMatch, onClose }: {
  album: AlbumDetail;
  item: UploadItem;
  fingerprints: PhotoFingerprintCache;
  onMatch: (originalId: string) => void;
  onClose: () => void;
}) {
  const preview = useRef<HTMLImageElement>(null);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>();
  const [suggestions, setSuggestions] = useState<string[]>();
  const selected = album.photos.find((photo) => photo.id === selectedId);
  const folders = new Map(album.folders.map((folder) => [folder.id, folder.name]));
  const stems = editedNameStems(item.file.name).map((stem) => stem?.toLowerCase());
  const suggestionRanks = new Map(suggestions?.map((id, rank) => [id, rank]));
  const query = search.trim().toLowerCase();
  const matches = album.photos.filter((photo) =>
    photo.fileName.toLowerCase().includes(query) || folders.get(photo.folderId)?.toLowerCase().includes(query));
  const rank = (photo: StudioPhoto) =>
    suggestionRanks.get(photo.id) ?? suggestionRanks.size + Number(!stems.includes(uploadNameStem(photo.fileName)));
  matches.sort((a, b) => rank(a) - rank(b));

  useEffect(() => {
    const url = URL.createObjectURL(item.file);
    const image = preview.current;
    if (image) image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [item.file]);

  const photos = album.photos;
  useEffect(() => {
    if (photos.length === 0) return;
    const controller = new AbortController();
    void suggestSimilarPhotos(item.file, photos, fingerprints, controller.signal).catch(() => []).then((ids) => {
      if (!controller.signal.aborted) setSuggestions(ids);
    });
    return () => controller.abort();
  }, [item.file, photos, fingerprints]);

  return (
    <Dialog open title="Chọn ảnh gốc để ghép" onClose={onClose}>
      <div className="mb-3 flex items-center gap-3 rounded-photo bg-neutral-100 p-2 text-sm">
        <div className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-photo bg-neutral-200">
          <ImageIcon width={20} height={20} className="text-neutral-500" />
          <img ref={preview} alt="" className="absolute inset-0 size-full object-cover"
            onLoad={(e) => { e.currentTarget.hidden = false; }}
            onError={(e) => { e.currentTarget.hidden = true; }} hidden />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-neutral-600">Bản chỉnh sửa</p>
          <p className="break-all font-medium">{item.file.name}</p>
        </div>
      </div>
      <input type="search" className={`${input} mb-2 w-full`} placeholder="Tìm theo tên ảnh hoặc thư mục"
        aria-label="Tìm ảnh gốc" value={search} onChange={(e) => setSearch(e.target.value)} />
      {photos.length > 0 && (
        <p role="status" className="mb-2 text-xs text-neutral-600">
          {!suggestions ? 'Đang tìm ảnh tương tự…' : suggestions.length > 0
            ? 'Chọn thumbnail để xác nhận ảnh gốc.'
            : 'Chưa có gợi ý phù hợp. Hãy chọn ảnh gốc bên dưới.'}
        </p>
      )}
      {matches.length === 0 ? (
        <p className="my-4 text-sm text-neutral-600">
          {album.photos.length === 0 ? 'Hãy tải ảnh gốc vào album trước.' : 'Không tìm thấy ảnh gốc phù hợp.'}
        </p>
      ) : (
        <ul className="grid max-h-[40dvh] grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3">
          {matches.map((photo) => (
            <li key={photo.id} className="min-w-0">
              <button type="button" aria-pressed={photo.id === selectedId} onClick={() => setSelectedId(photo.id)}
                className={`relative w-full overflow-hidden rounded-photo bg-neutral-100 text-left ring-1 ${photo.id === selectedId ? 'ring-2 ring-primary' : 'ring-neutral-200 hover:ring-primary'}`}>
                <PhotoThumbnail photo={photo} className="aspect-square w-full" />
                {suggestionRanks.has(photo.id) && (
                  <span className="absolute left-1.5 top-1.5 rounded-sm bg-surface/95 px-1.5 py-0.5 text-xs font-semibold text-neutral-900">
                    Gợi ý
                  </span>
                )}
                {photo.id === selectedId && <CheckIcon className="absolute right-1.5 top-1.5 rounded-full bg-surface p-0.5 text-primary" />}
                <div className="px-2 py-1.5 text-xs">
                  <span className="block truncate" title={photo.fileName}>{photo.fileName}</span>
                  <span className="block truncate text-neutral-600">{folders.get(photo.folderId)}{photo.edited && ' · Đã có bản sửa'}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <p className="mt-3 break-all text-sm text-neutral-700">
          Ảnh đã chọn: <strong>{selected.fileName}</strong>
          {selected.edited && ' · Lượt tải này sẽ thay bản sửa hiện tại.'}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={btn.secondary} onClick={onClose}>Để sau</button>
        <button type="button" className={btn.primary} disabled={!selected} onClick={() => selected && onMatch(selected.id)}>
          <UploadIcon width={16} height={16} /> Ghép và tải lên
        </button>
      </div>
    </Dialog>
  );
}

export function SingleEditedUploadDialog({ photo, item, onUpload, onClose, onRetry }: {
  photo: StudioPhoto;
  item: UploadItem | undefined;
  onUpload: (file: File) => void;
  onClose: () => void;
  onRetry: (item: UploadItem) => void;
}) {
  const busy = item?.status === 'queued' || item?.status === 'uploading' || item?.status === 'processing';
  return (
    <Dialog open title="Tải bản chỉnh sửa" onClose={onClose}>
      <div className="flex items-center gap-3 text-sm">
        <PhotoThumbnail photo={photo} className="size-16 shrink-0 rounded-photo" />
        <div className="min-w-0">
          <p className="text-xs text-neutral-600">Ảnh gốc</p>
          <p className="break-all font-medium">{photo.fileName}</p>
          {photo.edited && !item && <p className="text-neutral-600">File mới sẽ thay bản sửa hiện tại.</p>}
        </div>
      </div>
      {item && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm" role="status">
          <span className="break-all">{item.file.name}</span>
          <UploadFeedback item={item} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={btn.secondary} onClick={onClose}>Đóng</button>
        {item?.status === 'error' && item.retryable && (
          <button type="button" className={btn.primary} onClick={() => onRetry(item)}>Thử lại</button>
        )}
        {!busy && item?.status !== 'done' && (
          <label className={`${btn.primary} cursor-pointer focus-within:ring-2 focus-within:ring-primary`}>
            <UploadIcon width={16} height={16} /> Chọn file bản sửa
            <input type="file" className="sr-only" accept={IMAGE_PICKER_ACCEPT}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUpload(file);
                e.target.value = '';
              }} />
          </label>
        )}
      </div>
    </Dialog>
  );
}

function PhotoThumbnail({ photo, className }: { photo: StudioPhoto; className: string }) {
  return photo.thumbUrl
    ? <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" className={`${className} bg-neutral-100 object-cover`} />
    : <div className={`${className} grid place-items-center bg-neutral-100 text-neutral-500`}><ImageIcon width={24} height={24} /></div>;
}

export function UploadFeedback({ item }: { item: UploadItem }) {
  switch (item.status) {
    case 'needs-match':
    case 'error':
      return <span className="max-w-full break-words text-xs text-error">{item.error}</span>;
    case 'processing':
      return <span className="shrink-0 text-xs text-neutral-600">Đang xử lý ảnh…</span>;
    case 'done':
      return <span className="shrink-0 text-xs text-emerald-700">Xong</span>;
    default:
      return <progress className="h-1.5 w-28 shrink-0 accent-neutral-900" max={1} value={item.progress} aria-label={`Tiến độ ${item.file.name}`} />;
  }
}

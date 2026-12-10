import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AlbumDetail } from '@trap-anh/shared';
import { albumKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { UploadIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { IMAGE_PICKER_ACCEPT } from './upload-queue';
import { useUploader, type UploadKind } from './use-uploader';
import { DriveImportPanel, useDriveImportStatus } from './DriveImportPanel';

export function UploadPanel({ album }: { album: AlbumDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const uploader = useUploader(album.id);
  const [selectedKind, setKind] = useState<UploadKind>('ORIGINAL');
  const editsLocked = album.proofReviewEnabled && album.status === 'DELIVERED';
  const kind = editsLocked ? 'ORIGINAL' : selectedKind;
  const [folderId, setFolderId] = useState(album.folders[0]?.id ?? '');
  const [newFolder, setNewFolder] = useState('');
  const [dragging, setDragging] = useState(false);
  const [driveExpanded, setDriveExpanded] = useState<boolean | null>(null);
  const drivePanelId = useId();
  const driveStatus = useDriveImportStatus(album.id, kind === 'ORIGINAL');
  const driveOpen = driveExpanded ?? Boolean(driveStatus.data?.job);

  const createFolder = useMutation({
    mutationFn: (name: string) => studioApi.createFolder(album.id, name),
    onSuccess: async (folder) => {
      setNewFolder('');
      setFolderId(folder.id);
      await qc.invalidateQueries({ queryKey: albumKey(album.id) });
    },
    onError: (err) => toast(errorMessage(err), 'error'),
  });

  const addFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    // Bản sửa tự ghép theo tên nên không cần thư mục; ảnh gốc thì vào thư mục đang chọn.
    uploader.add([...list], kind, kind === 'ORIGINAL' ? folderId : undefined);
  };

  const done = uploader.items.filter((i) => i.status === 'done').length;
  const failed = uploader.items.filter((i) => i.status === 'error');

  return (
    <section className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Loại ảnh upload" className="inline-flex w-fit gap-0.5 rounded-panel bg-neutral-200/60 p-1">
        {(
          [
            ['ORIGINAL', 'Ảnh gốc cho khách chọn'],
            ['EDITED', 'Bản chỉnh sửa'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={kind === value}
            disabled={value === 'EDITED' && editsLocked}
            title={value === 'EDITED' && editsLocked ? 'Album đã bàn giao bản chỉnh đã duyệt' : undefined}
            onClick={() => setKind(value)}
            className={`rounded-button px-4 py-1.5 text-sm font-medium transition disabled:opacity-45 ${kind === value ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500 hover:text-neutral-900'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {kind === 'ORIGINAL' ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm font-medium text-neutral-700">
            Thư mục
            <select className={`${input} py-2`} value={folderId} onChange={(e) => setFolderId(e.target.value)}>
              {album.folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (newFolder.trim()) createFolder.mutate(newFolder.trim());
            }}
          >
            <input
              className={`${input} py-2`}
              placeholder="Thư mục mới (vd Tiệc)"
              aria-label="Tên thư mục mới"
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
            />
            <button type="submit" className={btn.secondary} disabled={!newFolder.trim() || createFolder.isPending}>
              Thêm
            </button>
          </form>
        </div>
      ) : (
        <p className="rounded-panel bg-sky-50 px-4 py-3 text-sm text-sky-900">
          Bản sửa tự ghép với ảnh gốc cùng tên (khác đuôi file vẫn được, vd IMG_0001.jpg ↔ IMG_0001.png). Upload lại cùng tên sẽ
          thay bản cũ. {album.proofReviewEnabled
            ? 'Sau khi upload, bấm “Gửi duyệt” để khách xem bản chỉnh trên link album.'
            : 'Khách chỉ thấy bản sửa khi bạn bấm “Đánh dấu đã giao”.'}
        </p>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center gap-3 rounded-panel border-2 border-dashed px-8 py-14 text-center transition ${
          dragging ? 'border-neutral-900 bg-neutral-100' : 'border-neutral-200 bg-white'
        }`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-neutral-100 text-neutral-600" aria-hidden="true">
          <UploadIcon />
        </span>
        <p className="text-sm text-neutral-600">
          <span className="hidden sm:inline">Kéo thả ảnh vào đây · </span>
          JPEG, PNG, WebP, HEIC/HEIF · tối đa 50MB/ảnh
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <label className={`${btn.primary} cursor-pointer focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2`}>
            Chọn ảnh từ máy
            <input
              type="file"
              multiple
              className="sr-only"
              accept={IMAGE_PICKER_ACCEPT}
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          {kind === 'ORIGINAL' && (
            <button type="button" className={btn.secondary} aria-expanded={driveOpen} aria-controls={drivePanelId}
              onClick={() => setDriveExpanded(!driveOpen)}>
              Nhập từ Google Drive
            </button>
          )}
        </div>
      </div>

      {kind === 'ORIGINAL' && (
        <div id={drivePanelId} hidden={!driveOpen}>
          <DriveImportPanel album={album} folderId={folderId} status={driveStatus} />
        </div>
      )}

      {uploader.items.length > 0 && (
        <div className="rounded-panel bg-white p-6 shadow-sm ring-1 ring-neutral-900/5 p-4">
          <div className="mb-2 flex items-center gap-2 text-sm">
            <span aria-live="polite">
              Xong {done}/{uploader.items.length}
              {failed.length > 0 && <span className="text-red-600"> · {failed.length} lỗi</span>}
              {uploader.running && ' · đang upload…'}
            </span>
            {done > 0 && (
              <button type="button" className={`${btn.ghost} ml-auto`} onClick={uploader.clearFinished}>
                Ẩn ảnh đã xong
              </button>
            )}
          </div>
          <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto text-sm">
            {uploader.items.map((i) => (
              <li key={i.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{i.file.name}</span>
                {i.status === 'error' ? (
                  <span className="max-w-[65%] text-xs text-red-600">{i.error}</span>
                ) : i.status === 'processing' ? (
                  <span className="shrink-0 text-xs text-neutral-600">Đang xử lý ảnh…</span>
                ) : i.status === 'done' ? (
                  <span className="shrink-0 text-xs text-emerald-700">Xong</span>
                ) : (
                  <progress className="h-1.5 w-28 shrink-0 accent-neutral-900" max={1} value={i.progress} aria-label={`Tiến độ ${i.file.name}`} />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

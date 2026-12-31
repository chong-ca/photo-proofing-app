import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AlbumDetail } from '@trap-anh/shared';
import { showAlbumFolders } from '../album-folders';
import { albumKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { Dropdown } from '../ui/Dropdown';
import { DownloadIcon, EyeOffIcon, ImageIcon, PencilIcon, PlusIcon, UploadIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { IMAGE_PICKER_ACCEPT } from './upload-queue';
import type { useUploader, UploadKind } from './use-uploader';
import { DriveImportPanel, useDriveImportStatus } from './DriveImportPanel';
import { EditedMatchDialog, UploadFeedback } from './EditedUploadDialogs';
import type { PhotoFingerprintCache } from './photo-similarity';

export function UploadPanel({ album, uploader }: { album: AlbumDetail; uploader: ReturnType<typeof useUploader> }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [kind, setKind] = useState<UploadKind>('ORIGINAL');
  const [matchingId, setMatchingId] = useState<string>();
  const [fingerprints] = useState<PhotoFingerprintCache>(() => new Map());
  const [selectedFolderId, setFolderId] = useState<string>();
  const folderId = (showAlbumFolders ? selectedFolderId : undefined) ?? album.folders[0]?.id ?? '';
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
    uploader.add([...list], kind === 'ORIGINAL'
      ? { kind, folderId }
      : { kind, originalNames: album.photos.map((photo) => photo.fileName) });
  };

  const done = uploader.items.filter((i) => i.status === 'done').length;
  const failed = uploader.items.filter((i) => i.status === 'error');
  const retryable = failed.filter((item) => item.retryable);
  const awaitingMatch = uploader.items.filter((i) => i.status === 'needs-match');
  const matching = awaitingMatch.find((i) => i.id === matchingId);

  return (
    <section className="flex flex-col gap-4">
      <div data-studio-guide="upload-kind" role="radiogroup" aria-label="Loại ảnh upload" className="inline-flex w-fit gap-0.5 rounded-panel bg-neutral-200/60 p-1">
        {(
          [
            ['ORIGINAL', 'Ảnh gốc', ImageIcon],
            ['EDITED', 'Bản chỉnh sửa', PencilIcon],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={kind === value}
            onClick={() => setKind(value)}
            className={`inline-flex items-center gap-1.5 rounded-button px-4 py-1.5 text-sm font-medium transition ${kind === value ? 'bg-surface text-neutral-900 shadow-sm' : 'text-neutral-500 hover:text-neutral-900'}`}
          >
            <Icon width={16} height={16} /> {label}
          </button>
        ))}
      </div>

      {kind === 'ORIGINAL' && showAlbumFolders && (
        <div className="flex flex-wrap items-end gap-2">
          <Dropdown
            label="Thư mục"
            showLabel
            className="w-52 max-w-full"
            value={folderId}
            options={album.folders.map((folder) => ({ value: folder.id, label: folder.name }))}
            onChange={setFolderId}
            placeholder={album.folders.length === 0 ? 'Chưa có thư mục' : 'Chọn thư mục'}
          />
          <form
            className="flex min-w-0 max-w-full flex-wrap gap-2 sm:flex-nowrap"
            onSubmit={(e) => {
              e.preventDefault();
              if (newFolder.trim()) createFolder.mutate(newFolder.trim());
            }}
          >
            <input
              className={`${input} min-w-0 flex-1 py-2`}
              placeholder="Thư mục mới (vd Tiệc)"
              aria-label="Tên thư mục mới"
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
            />
            <button type="submit" className={btn.secondary} disabled={!newFolder.trim() || createFolder.isPending}>
              <PlusIcon width={16} height={16} /> Thêm
            </button>
          </form>
        </div>
      )}
      {kind === 'EDITED' && (
        <p className="rounded-panel bg-sky-50 px-4 py-3 text-sm text-sky-900">
          File khớp tên với một ảnh gốc sẽ tự ghép, kể cả khi khác đuôi file hoặc có thêm -edit hay -final. Với file đổi tên hoặc trùng tên,
          chọn ảnh gốc trong danh sách chờ. Bản tải lên sẽ thay bản sửa hiện tại của ảnh đã ghép.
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
          dragging ? 'border-neutral-900 bg-neutral-100' : 'border-neutral-200 bg-surface'
        }`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-neutral-100 text-neutral-600" aria-hidden="true">
          <UploadIcon />
        </span>
        <p className="text-sm text-neutral-600">
          <span className="hidden sm:inline">Kéo thả ảnh vào đây · </span>
          JPEG, PNG, WebP, HEIC/HEIF · tối đa 50MB/ảnh
        </p>
        <p className="max-w-md text-xs text-neutral-500">
          Tráp Ảnh chỉ lưu bản cạnh dài tối đa 3000px để xem và tải về, không lưu file gốc. Studio hãy tự giữ file gốc để in ấn.
        </p>
        <div data-studio-guide="upload-files" className="flex flex-wrap justify-center gap-2">
          <label className={`${btn.primary} cursor-pointer focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2`}>
            <UploadIcon width={16} height={16} /> Chọn ảnh từ máy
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
              <DownloadIcon width={16} height={16} /> Nhập từ Google Drive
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
        <div className="rounded-panel bg-surface p-4 shadow-sm ring-1 ring-neutral-900/5">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <span aria-live="polite">
              Xong {done}/{uploader.items.length}
              {failed.length > 0 && <span className="text-error"> · {failed.length} lỗi</span>}
              {awaitingMatch.length > 0 && <span className="text-amber-800"> · {awaitingMatch.length} chờ ghép</span>}
              {uploader.running && ' · đang upload…'}
            </span>
            {retryable.length > 0 && (
              <button type="button" className={btn.secondary} onClick={() => uploader.retryMany(retryable)}>
                Thử lại {retryable.length} ảnh lỗi
              </button>
            )}
            {done > 0 && (
              <button type="button" className={`${btn.ghost} ml-auto`} onClick={uploader.clearFinished}>
                <EyeOffIcon width={16} height={16} /> Ẩn ảnh đã xong
              </button>
            )}
          </div>
          {uploader.running && <p className="mb-2 text-xs text-neutral-600">Giữ trang album mở đến khi tải ảnh xong.</p>}
          <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto text-sm">
            {uploader.items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 truncate" title={i.file.name}>{i.file.name}</span>
                {i.status === 'needs-match' ? (
                  <>
                    {i.error && <p className="basis-full text-xs text-amber-800">{i.error}</p>}
                    <button type="button" className={btn.secondary} aria-label={`Chọn ảnh gốc cho ${i.file.name}`}
                      onClick={() => setMatchingId(i.id)}>
                      Chọn ảnh gốc
                    </button>
                    <button type="button" className={btn.ghost} aria-label={`Bỏ qua ${i.file.name}`}
                      onClick={() => uploader.skip(i.id)}>
                      Bỏ qua
                    </button>
                  </>
                ) : (
                  <>
                    <UploadFeedback item={i} />
                    {i.retryable && (
                      <button type="button" className={btn.ghost} aria-label={`Thử lại ${i.file.name}`} onClick={() => uploader.retry(i)}>
                        Thử lại
                      </button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {matching && (
        <EditedMatchDialog key={matching.id} album={album} item={matching} fingerprints={fingerprints} onClose={() => setMatchingId(undefined)}
          onMatch={(originalId) => {
            uploader.match(matching, originalId);
            setMatchingId(undefined);
          }} />
      )}
    </section>
  );
}

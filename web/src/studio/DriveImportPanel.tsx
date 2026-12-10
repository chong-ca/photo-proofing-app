import { useEffect, useId, useState } from 'react';
import { DownloadIcon, SearchIcon, UndoIcon } from '../ui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { driveImportJobSchema, driveImportStatusSchema, type AlbumDetail, type DriveImportJob } from '@trap-anh/shared';
import { ApiError, api, errorMessage } from '../api/http';
import { albumKey, albumsKey } from '../api/studio';
import { btn, input } from '../ui/button';
import { showAlbumFolders } from '../album-folders';

const importKey = (albumId: string) => ['drive-import', albumId];
const importPath = (albumId: string) => `/api/albums/${albumId}/drive-imports`;
const panelClass = 'flex flex-col gap-3 rounded-panel bg-white p-4 ring-1 ring-neutral-900/5';

export function useDriveImportStatus(albumId: string, active: boolean) {
  return useQuery({
    queryKey: importKey(albumId),
    queryFn: ({ signal }) => api(importPath(albumId), { schema: driveImportStatusSchema, signal }),
    enabled: active,
    retry: false,
    refetchInterval: (query) => query.state.data?.job?.status === 'RUNNING' ? 2_000 : false,
  });
}

interface DriveImportPanelProps {
  album: AlbumDetail;
  folderId: string;
  status: ReturnType<typeof useDriveImportStatus>;
}

export function DriveImportPanel({ album, folderId, status }: DriveImportPanelProps) {
  const [url, setUrl] = useState('');
  const [checkedUrl, setCheckedUrl] = useState('');
  const urlId = useId();
  const qc = useQueryClient();
  const queryKey = importKey(album.id);
  const path = importPath(album.id);
  const updateJob = async (job: DriveImportJob) => {
    await qc.cancelQueries({ queryKey });
    qc.setQueryData(queryKey, { enabled: true, job });
  };
  const preview = useMutation({
    mutationFn: (submittedUrl: string) => api(`${path}/preview`, {
      method: 'POST', schema: driveImportJobSchema, body: { url: submittedUrl, folderId },
    }),
    onSuccess: async (job, submittedUrl) => {
      setCheckedUrl(submittedUrl);
      await updateJob(job);
    },
  });
  const confirm = useMutation({
    mutationFn: (id: string) => api(`${path}/${id}/confirm`, { method: 'POST', schema: driveImportJobSchema }),
    onSuccess: updateJob,
  });
  const job = status.data?.job;
  const finishedId = job?.status === 'DONE' ? job.id : undefined;
  useEffect(() => {
    if (!finishedId) return;
    void qc.invalidateQueries({ queryKey: albumKey(album.id) });
    void qc.invalidateQueries({ queryKey: albumsKey });
  }, [album.id, finishedId, qc]);

  if (!status.data?.enabled) {
    let message = 'Server chưa bật nhập từ Google Drive. Kiểm tra API key và khởi động lại server.';
    if (status.isPending) message = 'Đang kiểm tra kết nối Google Drive…';
    if (status.error) {
      message = status.error instanceof ApiError && status.error.status === 404
        ? 'Bản API đang chạy chưa có tính năng nhập từ Google Drive.'
        : 'Chưa lấy được trạng thái nhập từ Google Drive.';
    }
    return (
      <section className={panelClass}>
        <p role="status" className="text-sm text-neutral-700">{message}</p>
        {!status.isPending && (
          <button type="button" className={`${btn.secondary} self-start`} disabled={status.isFetching} onClick={() => void status.refetch()}>
            <UndoIcon width={16} height={16} /> Kiểm tra lại
          </button>
        )}
      </section>
    );
  }
  const busy = preview.isPending || confirm.isPending;
  const running = job?.status === 'RUNNING';
  const isPreview = job?.status === 'PREVIEW';
  const pending = job?.items.filter((item) => item.status === 'PENDING').length ?? 0;
  const imported = job?.items.filter((item) => item.status === 'IMPORTED').length ?? 0;
  const skipped = job?.items.filter((item) => item.status === 'SKIPPED').length ?? 0;
  const failed = job?.items.filter((item) => item.status === 'FAILED').length ?? 0;
  const target = showAlbumFolders ? album.folders.find((folder) => folder.id === job?.folderId) : undefined;
  const targetChanged = showAlbumFolders && isPreview && folderId !== job.folderId;
  const linkChanged = isPreview && url.trim() !== checkedUrl;
  const error = preview.error ?? confirm.error;

  return (
    <section className={panelClass}>
      {!running && (
        <form className="flex flex-col gap-2" onSubmit={(event) => {
          event.preventDefault();
          confirm.reset();
          preview.mutate(url.trim());
        }}>
          <label htmlFor={urlId} className="text-sm">Link ảnh hoặc thư mục Google Drive</label>
          <div className="flex flex-wrap gap-2">
            <input
              id={urlId}
              className={`${input} min-w-0 flex-1 py-2`}
              type="url"
              placeholder="https://drive.google.com/…"
              value={url}
              maxLength={2048}
              disabled={busy}
              onChange={(event) => {
                setUrl(event.target.value);
                preview.reset();
                confirm.reset();
              }}
            />
            <button type="submit" className={btn.secondary} disabled={busy || !folderId || !url.trim()}>
              <SearchIcon width={16} height={16} /> {preview.isPending ? 'Đang kiểm tra…' : 'Kiểm tra link'}
            </button>
          </div>
          <p className="text-xs text-neutral-600">Bật “Bất kỳ ai có đường liên kết” và cho phép tải xuống trên Drive.</p>
        </form>
      )}
      {job && (
        <div className="flex flex-col gap-2 text-sm">
          <p className="break-words font-medium">{job.sourceName}{target && ` → ${target.name}`}</p>
          <p aria-live="polite">
            {isPreview ? `${pending} ảnh có thể nhập` : `${imported} ảnh đã nhập`}
            {running && ' · Đang nhập…'}
            {skipped > 0 && ` · ${skipped} mục bỏ qua`}
            {failed > 0 && ` · ${failed} ảnh lỗi`}
          </p>
          {running && (
            <progress className="w-full" value={job.items.length - pending} max={job.items.length} aria-label="Tiến độ nhập từ Google Drive" />
          )}
          {job.items.length > 0 && (
            <details className="text-neutral-600">
              <summary className="cursor-pointer">Chi tiết từng mục</summary>
              <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto">
                {job.items.map((item) => (
                  <li key={item.id} className="break-words">
                    {item.fileName} · {item.message ?? (item.status === 'IMPORTED' ? 'Đã nhập' : 'Chờ nhập')}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {targetChanged && <p className="text-xs text-neutral-600">Thư mục đích đã thay đổi. Hãy kiểm tra lại link.</p>}
          {linkChanged && <p className="text-xs text-neutral-600">Link đã thay đổi. Hãy kiểm tra lại trước khi nhập.</p>}
          {isPreview && pending > 0 && (
            <button type="button" className={`${btn.primary} self-start`} disabled={busy || targetChanged || linkChanged} onClick={() => {
              preview.reset();
              confirm.mutate(job.id);
            }}>
              <DownloadIcon width={16} height={16} /> {confirm.isPending ? 'Đang bắt đầu…' : `Nhập ${pending} ảnh`}
            </button>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{errorMessage(error)}</p>}
      {running && status.isRefetchError && <p role="status" className="text-sm text-neutral-600">Đang kết nối lại để lấy tiến độ…</p>}
    </section>
  );
}

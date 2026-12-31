import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { editedNameStems, uploadNameStem, type PresignUploadRequest } from '@trap-anh/shared';
import { albumKey, albumsKey, studioApi } from '../api/studio';
import { shrinkPhoto } from './shrink-photo';
import { normalizeImageFile, runUploadBatches, validateFile, xhrPut, type UploadBatch, type UploadItem, type UploadTransport } from './upload-queue';

export type UploadKind = 'ORIGINAL' | 'EDITED';

type UploadTarget =
  | { kind: 'ORIGINAL'; folderId: string }
  | { kind: 'EDITED'; originalNames: readonly string[] }
  | { kind: 'EDITED'; originalPhotoId: string };

let nextId = 0;

/** Hàng đợi upload của một album; mỗi lô dùng loại ảnh và thư mục tại lúc thả file vào. */
export function useUploader(albumId: string) {
  const qc = useQueryClient();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [running, setRunning] = useState(false);
  // Trình duyệt có thể cảnh báo khi reload/đóng trang trong lúc còn file cần xử lý.
  const hasPendingFiles = running || items.some((item) => item.status === 'needs-match' || item.retryable);
  useEffect(() => {
    if (!hasPendingFiles) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasPendingFiles]);
  const pending = useRef<UploadBatch[][]>([]);
  // Ref chứ không phải state: hai lần thả file liên tiếp trong cùng một frame vẫn chỉ mở một vòng xử lý.
  const draining = useRef(false);
  // Giữ đúng đích upload của từng file, kể cả studio đổi tab/thư mục trước khi thử lại.
  const transports = useRef(new Map<string, { transport: UploadTransport; canRetry: boolean }>());

  const update = useCallback((id: string, patch: Partial<UploadItem>) => {
    const target = transports.current.get(id);
    if (patch.status === 'done' || patch.status === 'needs-match' || (patch.status === 'error' && !patch.retryable)) {
      transports.current.delete(id);
    } else if (target && patch.status === 'error') target.canRetry = true;
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }, []);

  const transportFor = useCallback(
    (kind: UploadKind, folderId?: string, originalPhotoId?: string): UploadTransport => ({
      prepare: shrinkPhoto,
      presign: async (files) => {
        const res = await studioApi.presign(albumId, {
          kind,
          ...(folderId ? { folderId } : {}),
          files: files.map((file) => ({
            fileName: file.name,
            contentType: file.type as PresignUploadRequest['files'][number]['contentType'],
            sizeBytes: file.size,
          })),
        });
        if (res.uploads.length !== files.length) throw new Error('Server không cấp đủ link upload');
        return res.uploads;
      },
      put: xhrPut,
      finalize: async (key, fileName) => {
        await studioApi.finalize(albumId, {
          kind, key, fileName,
          ...(folderId ? { folderId } : {}),
          ...(originalPhotoId ? { originalPhotoId } : {}),
        });
      },
    }),
    [albumId],
  );

  const drain = useCallback(async () => {
    draining.current = true;
    setRunning(true);
    try {
      while (pending.current.length > 0) {
        for (let batch = pending.current.shift(); batch; batch = pending.current.shift()) {
          await runUploadBatches(batch, { onUpdate: update });
          // Làm mới sau mỗi lô để ảnh hiện dần, không đợi cả trăm ảnh xong.
          await qc.invalidateQueries({ queryKey: albumKey(albumId) });
        }
        await qc.invalidateQueries({ queryKey: albumsKey });
      }
    } finally {
      draining.current = false;
      setRunning(false);
    }
  }, [albumId, qc, update]);

  const enqueue = useCallback((queued: UploadItem[], transport: UploadTransport) => {
    if (queued.length === 0) return;
    for (const item of queued) transports.current.set(item.id, { transport, canRetry: false });
    pending.current.push([{ items: queued, transport }]);
    if (!draining.current) void drain();
  }, [drain]);

  const add = useCallback(
    (files: File[], target: UploadTarget) => {
      const added = files.map(normalizeImageFile).map<UploadItem>((file) => {
        const error = validateFile(file);
        return { id: `u${++nextId}`, file, status: error ? 'error' : 'queued', progress: 0, error };
      });
      if ('originalNames' in target) {
        const counts = new Map<string, number>();
        for (const name of target.originalNames) {
          const stem = uploadNameStem(name);
          counts.set(stem, (counts.get(stem) ?? 0) + 1);
        }
        const queuedNames = new Set<string>();
        for (const item of added) {
          if (item.status !== 'queued') continue;
          const [exact, fallback] = editedNameStems(item.file.name);
          const exactStem = exact.toLowerCase();
          const stem = !counts.has(exactStem) && fallback ? fallback.toLowerCase() : exactStem;
          if (counts.get(stem) !== 1 || queuedNames.has(stem)) item.status = 'needs-match';
          else queuedNames.add(stem);
        }
      }
      setItems((list) => [...list, ...added]);
      const folderId = target.kind === 'ORIGINAL' ? target.folderId : undefined;
      const originalPhotoId = 'originalPhotoId' in target ? target.originalPhotoId : undefined;
      enqueue(added.filter((item) => item.status === 'queued'), transportFor(target.kind, folderId, originalPhotoId));
      return added.map((item) => item.id);
    },
    [enqueue, transportFor],
  );

  const match = useCallback((item: UploadItem, originalPhotoId: string) => {
    if (item.status !== 'needs-match') return;
    const queued: UploadItem = { ...item, status: 'queued', progress: 0, error: null, retryable: false, uploadedKey: undefined };
    update(item.id, queued);
    enqueue([queued], transportFor('EDITED', undefined, originalPhotoId));
  }, [enqueue, transportFor, update]);

  const retryMany = useCallback((failed: UploadItem[]) => {
    const groups = new Map<UploadTransport, UploadItem[]>();
    for (const item of failed) {
      const target = transports.current.get(item.id);
      if (item.status !== 'error' || !target?.canRetry) continue;
      target.canRetry = false; // Chặn bấm đúp trước khi React render.
      const queued: UploadItem = { ...item, status: 'queued', progress: item.uploadedKey ? 1 : 0, error: null, retryable: false };
      update(item.id, queued);
      const group = groups.get(target.transport) ?? [];
      group.push(queued);
      groups.set(target.transport, group);
    }
    if (!groups.size) return;
    pending.current.push(Array.from(groups, ([transport, items]) => ({ items, transport })));
    if (!draining.current) void drain();
  }, [drain, update]);

  const retry = useCallback((item: UploadItem) => retryMany([item]), [retryMany]);

  const skip = useCallback((id: string) =>
    setItems((list) => list.filter((item) => item.id !== id || item.status !== 'needs-match')), []);

  const clearFinished = useCallback(() => setItems((list) => list.some((i) => i.status === 'done') ? list.filter((i) => i.status !== 'done') : list), []);

  return { items, running, add, match, retry, retryMany, skip, clearFinished };
}

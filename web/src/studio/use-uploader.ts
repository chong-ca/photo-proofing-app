import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { PresignUploadRequest } from '@trap-anh/shared';
import { albumKey, albumsKey, studioApi } from '../api/studio';
import { normalizeImageFile, runUploads, validateFile, xhrPut, type UploadItem, type UploadTransport } from './upload-queue';

export type UploadKind = 'ORIGINAL' | 'EDITED';

let nextId = 0;

/** Hàng đợi upload của một album; mỗi lô dùng loại ảnh và thư mục tại lúc thả file vào. */
export function useUploader(albumId: string) {
  const qc = useQueryClient();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [running, setRunning] = useState(false);
  const pending = useRef<{ items: UploadItem[]; transport: UploadTransport }[]>([]);
  // Ref chứ không phải state: hai lần thả file liên tiếp trong cùng một frame vẫn chỉ mở một vòng xử lý.
  const draining = useRef(false);

  const update = useCallback((id: string, patch: Partial<UploadItem>) => {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }, []);

  const transportFor = useCallback(
    (kind: UploadKind, folderId: string | undefined): UploadTransport => ({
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
        await studioApi.finalize(albumId, { kind, key, fileName, ...(folderId ? { folderId } : {}) });
      },
    }),
    [albumId],
  );

  const drain = useCallback(async () => {
    draining.current = true;
    setRunning(true);
    for (let batch = pending.current.shift(); batch; batch = pending.current.shift()) {
      await runUploads(batch.items, batch.transport, { onUpdate: update });
      // Làm mới sau mỗi lô để ảnh hiện dần, không đợi cả trăm ảnh xong.
      await qc.invalidateQueries({ queryKey: albumKey(albumId) });
    }
    await qc.invalidateQueries({ queryKey: albumsKey });
    draining.current = false;
    setRunning(false);
  }, [albumId, qc, update]);

  const add = useCallback(
    (files: File[], kind: UploadKind, folderId: string | undefined) => {
      const added = files.map(normalizeImageFile).map<UploadItem>((file) => {
        const error = validateFile(file);
        return { id: `u${++nextId}`, file, status: error ? 'error' : 'queued', progress: 0, error };
      });
      setItems((list) => [...list, ...added]);
      pending.current.push({ items: added, transport: transportFor(kind, folderId) });
      if (!draining.current) void drain();
    },
    [drain, transportFor],
  );

  const clearFinished = useCallback(() => setItems((list) => list.filter((i) => i.status !== 'done')), []);

  return { items, running, add, clearFinished };
}

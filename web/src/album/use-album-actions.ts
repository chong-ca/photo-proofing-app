import { useCallback, useState } from 'react';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import type { PrintMark, PublicAlbum } from '@trap-anh/shared';
import { albumKey, publicApi } from '../api/public';
import { ApiError, errorMessage } from '../api/http';
import { useToast } from '../ui/toast';
import { withPick } from './album-cache';

interface PrintAction { photoId: string; mark: PrintMark }
type PendingAction = { kind: 'pick'; photoId: string } | ({ kind: 'print' } & PrintAction) | { kind: 'submit' } | { kind: 'name-only' };

/**
 * Chọn/bỏ chọn ảnh với cập nhật lạc quan, và gom luồng "chưa khai tên": mở hộp nhập tên,
 * khai xong thì tự làm tiếp thao tác đang dở.
 */
export function useAlbumActions(token: string, album: PublicAlbum) {
  const qc = useQueryClient();
  const toast = useToast();
  const key = albumKey(token);
  const picking = useIsMutating({ mutationKey: ['pick', token] }) > 0;
  const printMutationKey = ['print-pick', token] as const;
  const printing = useIsMutating({ mutationKey: printMutationKey }) > 0;
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const handleError = useCallback(
    (err: unknown, retry: PendingAction) => {
      if (err instanceof ApiError && err.status === 401 && err.body.needsName) {
        setPending(retry);
        return;
      }
      toast(errorMessage(err), 'error');
    },
    [toast],
  );

  function refreshAfterSelections() {
    // Chờ cả hai loại thao tác lưu xong để lần tải lại không đè lên lượt chọn đang chờ.
    const pendingPicks = qc.isMutating({ mutationKey: ['pick', token] });
    const pendingPrints = qc.isMutating({ mutationKey: printMutationKey });
    if (pendingPicks + pendingPrints === 1) void qc.invalidateQueries({ queryKey: key });
  }

  const pickMutation = useMutation({
    mutationKey: ['pick', token],
    mutationFn: ({ photoId, picked }: { photoId: string; picked: boolean }) =>
      picked ? publicApi.pick(token, photoId) : publicApi.unpick(token, photoId),
    onMutate: async ({ photoId, picked }) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<PublicAlbum>(key);
      const meId = previous?.me?.id;
      if (previous && meId) qc.setQueryData(key, withPick(previous, photoId, meId, picked));
      return { previous };
    },
    onError: (err, { photoId }, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      handleError(err, { kind: 'pick', photoId });
    },
    onSettled: refreshAfterSelections,
  });

  const printMutation = useMutation({
    mutationKey: printMutationKey,
    mutationFn: ({ photoId, mark }: PrintAction) => publicApi.markPrint(token, photoId, mark),
    onSuccess: async (_result, { photoId, mark }) => {
      await qc.cancelQueries({ queryKey: key });
      const flag = mark.kind === 'gate' ? 'gatePrint' : 'tablePrint';
      qc.setQueryData<PublicAlbum>(key, (current) => current && ({
        ...current,
        photos: current.photos.map((photo) => photo.id === photoId ? { ...photo, [flag]: mark.selected } : photo),
      }));
    },
    onError: (err, action) => {
      handleError(err, { kind: 'print', ...action });
    },
    onSettled: refreshAfterSelections,
  });

  const submitMutation = useMutation({
    mutationFn: () => publicApi.submit(token),
    onSuccess: (res) => {
      setConfirmSubmit(false);
      toast(res.pickedCount > 0 ? `Đã chốt ${res.pickedCount} ảnh. Studio sẽ nhận được danh sách của bạn.` : 'Đã chốt ảnh in và gửi studio.');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 401 && err.body.needsName) setConfirmSubmit(false);
      handleError(err, { kind: 'submit' });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  const togglePick = useCallback(
    (photoId: string) => {
      const current = qc.getQueryData<PublicAlbum>(key) ?? album;
      if (!current.me) {
        setPending({ kind: 'pick', photoId });
        return;
      }
      const photo = current.photos.find((p) => p.id === photoId);
      if (!photo) return;
      const picked = !photo.pickedBy.includes(current.me.id);
      pickMutation.mutate({ photoId, picked });
    },
    [album, key, pickMutation, qc],
  );

  function markPrint(photoId: string, mark: PrintMark) {
    if (qc.isMutating({ mutationKey: printMutationKey }) > 0) return;
    const current = qc.getQueryData<PublicAlbum>(key) ?? album;
    if (!current.me) setPending({ kind: 'print', photoId, mark });
    else printMutation.mutate({ photoId, mark });
  }

  const requestSubmit = useCallback(() => {
    if (!album.me) setPending({ kind: 'submit' });
    else setConfirmSubmit(true);
  }, [album.me]);

  /** Gọi sau khi khai tên xong: làm tiếp thao tác đã bị chặn vì chưa có tên. */
  const resumeAfterJoin = useCallback(() => {
    const action = pending;
    setPending(null);
    if (action?.kind === 'pick') togglePick(action.photoId);
    if (action?.kind === 'print') printMutation.mutate(action);
    if (action?.kind === 'submit') setConfirmSubmit(true);
  }, [pending, printMutation, togglePick]);

  return {
    togglePick,
    markPrint,
    requestSubmit,
    submit: () => submitMutation.mutate(),
    picking,
    printing,
    submitting: submitMutation.isPending,
    confirmSubmit,
    cancelSubmit: () => setConfirmSubmit(false),
    needsName: pending !== null,
    /** Mở hộp khai tên mà không có thao tác nào chờ (vd trước khi góp ý). */
    askName: () => setPending({ kind: 'name-only' }),
    cancelJoin: () => setPending(null),
    resumeAfterJoin,
  };
}

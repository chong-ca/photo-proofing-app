import { useCallback, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { PublicAlbum } from '@proofing/shared';
import { albumKey, publicApi } from '../api/public';
import { ApiError, errorMessage } from '../api/http';
import { useToast } from '../ui/toast';
import { exceedsQuota, withPick } from './album-cache';

type PendingAction = { kind: 'pick'; photoId: string } | { kind: 'submit' } | { kind: 'name-only' };

/**
 * Chọn/bỏ chọn ảnh với cập nhật lạc quan, và gom luồng "chưa khai tên": mở hộp nhập tên,
 * khai xong thì tự làm tiếp thao tác đang dở.
 */
export function useAlbumActions(token: string, album: PublicAlbum) {
  const qc = useQueryClient();
  const toast = useToast();
  const key = albumKey(token);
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
    onSettled: () => {
      // Đang bấm nhanh nhiều ảnh: chỉ tải lại khi lượt cuối xong, kẻo dữ liệu cũ đè lên lượt đang chờ.
      if (qc.isMutating({ mutationKey: ['pick', token] }) === 1) void qc.invalidateQueries({ queryKey: key });
    },
  });

  const submitMutation = useMutation({
    mutationFn: () => publicApi.submit(token),
    onSuccess: (res) => {
      setConfirmSubmit(false);
      toast(`Đã chốt ${res.pickedCount} ảnh. Studio sẽ nhận được danh sách của bạn.`);
    },
    onError: (err) => {
      setConfirmSubmit(false);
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
      if (picked && exceedsQuota(current, photoId)) {
        toast(`Đã chọn đủ ${current.quota} ảnh. Bỏ bớt một ảnh để chọn ảnh khác.`, 'error');
        return;
      }
      pickMutation.mutate({ photoId, picked });
    },
    [album, key, pickMutation, qc, toast],
  );

  const requestSubmit = useCallback(() => {
    if (!album.me) setPending({ kind: 'submit' });
    else setConfirmSubmit(true);
  }, [album.me]);

  /** Gọi sau khi khai tên xong: làm tiếp thao tác đã bị chặn vì chưa có tên. */
  const resumeAfterJoin = useCallback(() => {
    const action = pending;
    setPending(null);
    if (action?.kind === 'pick') togglePick(action.photoId);
    if (action?.kind === 'submit') setConfirmSubmit(true);
  }, [pending, togglePick]);

  return {
    togglePick,
    requestSubmit,
    submit: () => submitMutation.mutate(),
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

import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AlbumDetail, Comment } from '@proofing/shared';
import { albumCommentsKey, albumKey, albumsKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { BeforeAfter } from '../ui/BeforeAfter';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useEscapeLayer } from '../ui/escape-stack';
import { btn, input } from '../ui/button';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, HeartIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { DrawingLayer } from '../album/DrawingLayer';
import { formatDateTime } from '../album/deadline';

interface ViewerProps {
  album: AlbumDetail;
  comments: Comment[];
  order: string[];
  photoId: string;
  onNavigate: (photoId: string) => void;
  onClose: () => void;
}

export function StudioPhotoViewer(props: ViewerProps) {
  return <ViewerInner key={props.photoId} {...props} />;
}

function ViewerInner({ album, comments, order, photoId, onNavigate, onClose }: ViewerProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const [reply, setReply] = useState('');
  const [shown, setShown] = useState<Comment | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [compare, setCompare] = useState(true);

  const index = order.indexOf(photoId);
  const photo = album.photos.find((p) => p.id === photoId);
  const prevId = index > 0 ? order[index - 1] : undefined;
  const nextId = index >= 0 && index < order.length - 1 ? order[index + 1] : undefined;
  const names = new Map(album.choosers.map((c) => [c.id, c.displayName]));
  const photoComments = comments.filter((c) => c.photoId === photoId);

  useEscapeLayer(true, onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target instanceof Element && e.target.closest('input, textarea, select'))) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (e.key === 'ArrowLeft' && prevId) onNavigate(prevId);
      if (e.key === 'ArrowRight' && nextId) onNavigate(nextId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prevId, nextId, onNavigate]);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: albumKey(album.id) }),
      qc.invalidateQueries({ queryKey: albumCommentsKey(album.id) }),
    ]);

  const addReply = useMutation({
    mutationFn: (body: string) => studioApi.addComment(album.id, photoId, { body }),
    onSuccess: async () => {
      setReply('');
      await refresh();
    },
    onError: (err) => toast(errorMessage(err), 'error'),
  });
  const removeComment = useMutation({
    mutationFn: (commentId: string) => studioApi.deleteComment(album.id, commentId),
    onSuccess: refresh,
    onError: (err) => toast(errorMessage(err), 'error'),
  });
  const setCover = useMutation({
    mutationFn: () => studioApi.updateAlbum(album.id, { coverPhotoId: photoId }),
    onSuccess: async (saved) => {
      qc.setQueryData(albumKey(album.id), saved);
      await qc.invalidateQueries({ queryKey: albumsKey });
      toast('Đã đặt làm ảnh bìa');
    },
    onError: (err) => toast(errorMessage(err), 'error'),
  });
  const removePhoto = useMutation({
    mutationFn: () => studioApi.removePhoto(album.id, photoId),
    onSuccess: async () => {
      setConfirmDelete(false);
      // Xoá xong chuyển sang ảnh kế bên thay vì đóng hẳn, để dọn nhiều ảnh liên tiếp cho nhanh.
      if (nextId) onNavigate(nextId);
      else if (prevId) onNavigate(prevId);
      else onClose();
      await refresh();
    },
    onError: (err) => {
      setConfirmDelete(false);
      toast(errorMessage(err), 'error');
    },
  });

  if (!photo) return null;
  const showCompare = photo.edited !== null && compare;

  return (
    <div role="dialog" aria-label={`Ảnh ${photo.fileName}`} className="fixed inset-0 z-40 flex animate-fade-in flex-col bg-neutral-950 text-white md:flex-row">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-2 px-3 py-3 text-sm">
          <button type="button" aria-label="Đóng" className="rounded-full bg-white/10 p-2 transition hover:bg-white/20" onClick={onClose}>
            <CloseIcon width={18} height={18} />
          </button>
          <span className="truncate font-medium text-white/90">{photo.fileName}</span>
          {photo.edited && (
            <label className="ml-3 flex items-center gap-1.5 text-white/80">
              <input className="h-4 w-4 accent-rose-500" type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
              So sánh trước/sau
            </label>
          )}
          <span className="ml-auto shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs tabular-nums text-white/70">
            {index + 1}/{order.length}
          </span>
        </div>
        <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-2">
          {showCompare && photo.edited ? (
            <BeforeAfter
              before={photo.previewUrl}
              after={photo.edited.previewUrl}
              alt={photo.fileName}
              className="max-h-[60dvh] md:max-h-[calc(100dvh-6rem)]"
            />
          ) : (
            <div className="relative">
              <img
                src={photo.previewUrl}
                alt={photo.fileName}
                className="block max-h-[60dvh] max-w-full rounded-lg object-contain md:max-h-[calc(100dvh-6rem)]"
              />
              {shown?.drawing && <DrawingLayer strokes={shown.drawing} />}
            </div>
          )}
          {prevId && (
            <button
              type="button"
              aria-label="Ảnh trước"
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2.5 backdrop-blur transition hover:bg-white/20"
              onClick={() => onNavigate(prevId)}
            >
              <ChevronLeftIcon />
            </button>
          )}
          {nextId && (
            <button
              type="button"
              aria-label="Ảnh sau"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2.5 backdrop-blur transition hover:bg-white/20"
              onClick={() => onNavigate(nextId)}
            >
              <ChevronRightIcon />
            </button>
          )}
        </div>
      </div>

      <aside className="flex max-h-[40dvh] min-h-0 flex-col rounded-t-3xl bg-white text-neutral-900 md:max-h-none md:w-96 md:rounded-none">
        <div className="border-b border-neutral-100 px-5 py-4 text-sm">
          <p>
            {photo.pickedBy.length > 0 ? (
              <>
                <HeartIcon filled width={14} height={14} className="-mt-0.5 mr-1 inline text-rose-500" />
                <span className="font-semibold text-rose-600">Đã chọn</span> bởi {photo.pickedBy.map((id) => names.get(id) ?? '?').join(', ')}
              </>
            ) : (
              <span className="text-neutral-500">Khách chưa chọn ảnh này</span>
            )}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={`${btn.secondary} py-1.5`}
              disabled={album.coverPhotoId === photo.id || setCover.isPending}
              onClick={() => setCover.mutate()}
            >
              {album.coverPhotoId === photo.id ? 'Đang là ảnh bìa' : 'Đặt làm ảnh bìa'}
            </button>
            <button type="button" className={`${btn.ghost} text-red-600`} onClick={() => setConfirmDelete(true)}>
              Xoá ảnh
            </button>
          </div>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto px-5 py-3 text-sm" aria-label="Góp ý">
          {photoComments.length === 0 && <li className="text-neutral-400">Chưa có góp ý.</li>}
          {photoComments.map((c) => (
            <li key={c.id} className={`mb-2 rounded-2xl px-3.5 py-2.5 ${c.author.kind === 'studio' ? 'bg-rose-50' : 'bg-neutral-50'}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{c.author.kind === 'studio' ? `${c.author.name} (studio)` : c.author.name}</span>
                <time className="text-xs text-neutral-400" dateTime={c.createdAt}>
                  {formatDateTime(c.createdAt)}
                </time>
              </div>
              {c.tags.length > 0 && <p className="mt-0.5 text-xs text-neutral-600">{c.tags.join(' · ')}</p>}
              {c.body && <p className="mt-0.5 whitespace-pre-wrap break-words">{c.body}</p>}
              <div className="mt-1 flex gap-3 text-xs">
                {c.drawing && (
                  <button
                    type="button"
                    className="text-rose-600 hover:underline"
                    onClick={() => {
                      setCompare(false);
                      setShown(shown?.id === c.id ? null : c);
                    }}
                  >
                    {shown?.id === c.id ? 'Ẩn nét vẽ' : 'Xem nét vẽ'}
                  </button>
                )}
                {c.mine && (
                  <button type="button" className="text-neutral-500 hover:text-red-600" onClick={() => removeComment.mutate(c.id)}>
                    Xoá
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>

        <form
          className="flex gap-2 border-t border-neutral-100 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (reply.trim()) addReply.mutate(reply.trim());
          }}
        >
          <input
            className={`${input} min-w-0 flex-1 rounded-full py-2 text-sm`}
            placeholder="Trả lời khách…"
            aria-label="Trả lời góp ý"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />
          <button type="submit" className={`${btn.primary} py-2`} disabled={!reply.trim() || addReply.isPending}>
            Gửi
          </button>
        </form>
      </aside>

      <ConfirmDialog
        open={confirmDelete}
        title={`Xoá ảnh ${photo.fileName}?`}
        confirmLabel="Xoá ảnh"
        danger
        busy={removePhoto.isPending}
        onConfirm={() => removePhoto.mutate()}
        onCancel={() => setConfirmDelete(false)}
      >
        Ảnh, lượt chọn và góp ý của khách trên ảnh này sẽ bị xoá{photo.edited ? ', kèm cả bản chỉnh sửa' : ''}. Không khôi phục được.
      </ConfirmDialog>
    </div>
  );
}

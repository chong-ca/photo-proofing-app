import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AlbumDetail } from '@trap-anh/shared';
import { errorMessage } from '../api/http';
import { proofReviewApi } from '../api/proof-review';
import { albumKey } from '../api/studio';
import { btn } from '../ui/button';
import { useToast } from '../ui/toast';

const STATE_LABEL = {
  PENDING: 'Chờ khách duyệt',
  APPROVED: 'Đã duyệt',
  CHANGES_REQUESTED: 'Cần chỉnh thêm',
} as const;

export function ProofReviewPanel({ album, onOpenPhoto }: {
  album: AlbumDetail;
  onOpenPhoto: (id: string) => void;
}) {
  const toast = useToast();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: albumKey(album.id) });
  const showError = (err: unknown) => {
    toast(errorMessage(err), 'error');
    void refresh();
  };
  const configure = useMutation({
    mutationFn: (enabled: boolean) => proofReviewApi.configure(album.id, enabled),
    onSuccess: refresh,
    onError: showError,
  });
  const send = useMutation({
    mutationFn: (editedPhotoIds: string[]) => proofReviewApi.send(album.id, { editedPhotoIds }),
    onSuccess: async () => {
      await refresh();
      toast('Đã gửi bản chỉnh để khách duyệt qua link album');
    },
    onError: showError,
  });

  if (album.status === 'DELIVERED') return null;
  const edits = album.photos.flatMap(({ id, edited }) => edited ? [{ originalId: id, ...edited }] : []);
  const unsent = edits.filter((edit) => !edit.proofReview);
  const approved = edits.filter((edit) => edit.proofReview?.state === 'APPROVED').length;

  return (
    <section aria-label="Duyệt bản chỉnh" className="mt-5 rounded-panel bg-white p-4 ring-1 ring-neutral-900/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Duyệt bản chỉnh</h2>
          {album.proofReviewEnabled && album.status === 'EDITING' && (
            <p className="mt-1 text-sm text-neutral-600" aria-live="polite">{approved}/{edits.length} bản chỉnh đã được khách duyệt</p>
          )}
        </div>
        {!album.proofReviewStarted && (
          <label className="inline-flex items-center gap-2 text-sm text-neutral-700">
            <input
              type="checkbox"
              checked={album.proofReviewEnabled ?? false}
              disabled={configure.isPending || send.isPending}
              onChange={(e) => configure.mutate(e.currentTarget.checked)}
              className="size-4 accent-primary"
            />
            Yêu cầu khách duyệt trước khi giao
          </label>
        )}
      </div>
      {album.proofReviewEnabled && album.status === 'EDITING' && (
        <div className="mt-3 flex flex-wrap items-start gap-3">
          <button
            type="button"
            className={btn.primary}
            disabled={configure.isPending || send.isPending || unsent.length === 0}
            onClick={() => send.mutate(unsent.map((edit) => edit.id))}
          >
            {send.isPending ? 'Đang gửi…' : `Gửi duyệt${unsent.length ? ` (${unsent.length})` : ''}`}
          </button>
          {edits.length > 0 && (
            <details className="min-w-0 flex-1 rounded-field bg-neutral-50 px-3.5 py-2.5 text-sm">
              <summary className="cursor-pointer font-medium">Tiến độ theo ảnh</summary>
              <ul className="mt-2 max-h-64 divide-y divide-neutral-200 overflow-y-auto">
                {edits.map((edit) => (
                  <li key={edit.id} className="py-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <button type="button" className="break-all text-left font-medium underline" onClick={() => onOpenPhoto(edit.originalId)}>
                        {edit.fileName}
                      </button>
                      <span className="text-neutral-600">{edit.proofReview ? STATE_LABEL[edit.proofReview.state] : 'Chưa gửi duyệt'}</span>
                    </div>
                    {edit.proofReview?.note && <p className="mt-1 whitespace-pre-wrap break-words text-neutral-700">{edit.proofReview.note}</p>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

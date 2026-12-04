import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { COMMENT_BODY_MAX, DRAWING_STROKES_MAX, type Comment, type PublicAlbum } from '@proofing/shared';
import { albumKey, commentsKey, publicApi } from '../api/public';
import { ApiError, errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { PencilIcon, TrashIcon, UndoIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { formatDateTime } from './deadline';
import type { Point } from './drawing';

export interface DraftDrawing {
  active: boolean;
  strokes: Point[][];
}

interface CommentPanelProps {
  token: string;
  album: PublicAlbum;
  photoId: string;
  draft: DraftDrawing;
  onDraftChange: (d: DraftDrawing) => void;
  shownDrawingId: string | null;
  onShowDrawing: (comment: Comment | null) => void;
  onNeedName: () => void;
}

export function CommentPanel(props: CommentPanelProps) {
  const { token, album, photoId, draft, onDraftChange, shownDrawingId, onShowDrawing, onNeedName } = props;
  const qc = useQueryClient();
  const toast = useToast();
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<string[]>([]);

  const comments = useQuery({
    queryKey: commentsKey(token, photoId),
    queryFn: ({ signal }) => publicApi.comments(token, photoId, signal),
  });

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: commentsKey(token, photoId) }),
      qc.invalidateQueries({ queryKey: albumKey(token) }),
    ]);

  const create = useMutation({
    mutationFn: () =>
      publicApi.addComment(token, photoId, {
        ...(body.trim() ? { body: body.trim() } : {}),
        tags,
        ...(draft.strokes.length > 0 ? { drawing: draft.strokes } : {}),
      }),
    onSuccess: async () => {
      setBody('');
      setTags([]);
      onDraftChange({ active: false, strokes: [] });
      await refresh();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.body.needsName) onNeedName();
      else toast(errorMessage(err), 'error');
    },
  });

  const remove = useMutation({
    mutationFn: (commentId: string) => publicApi.deleteComment(token, commentId),
    onSuccess: refresh,
    onError: (err) => toast(errorMessage(err), 'error'),
  });

  const canSend = (body.trim() !== '' || tags.length > 0 || draft.strokes.length > 0) && !create.isPending;
  const toggleTag = (t: string) => setTags((list) => (list.includes(t) ? list.filter((x) => x !== t) : [...list, t]));

  return (
    <section aria-label="Góp ý cho ảnh" className="flex min-h-0 flex-1 flex-col">
      <h2 className="px-5 pt-4 text-sm font-semibold text-neutral-900">Góp ý</h2>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {comments.isPending && <p className="text-sm text-neutral-500">Đang tải góp ý…</p>}
        {comments.isError && <p className="text-sm text-red-600">{errorMessage(comments.error)}</p>}
        {comments.data?.length === 0 && <p className="text-sm text-neutral-400">Chưa có góp ý cho ảnh này.</p>}
        <ul className="flex flex-col gap-3">
          {comments.data?.map((c) => (
            <li key={c.id} className={`rounded-2xl px-3.5 py-2.5 text-sm ${c.author.kind === 'studio' ? 'bg-rose-50' : 'bg-neutral-50'}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className={`font-semibold ${c.author.kind === 'studio' ? 'text-rose-700' : 'text-neutral-900'}`}>
                  {c.author.name}
                </span>
                <time className="text-xs text-neutral-400" dateTime={c.createdAt}>
                  {formatDateTime(c.createdAt)}
                </time>
              </div>
              {c.tags.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {c.tags.map((t) => (
                    <span key={t} className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-neutral-700 shadow-sm">
                      {t}
                    </span>
                  ))}
                </div>
              )}
              {c.body && <p className="mt-1 whitespace-pre-wrap break-words text-neutral-800">{c.body}</p>}
              <div className="mt-1 flex gap-3 text-xs">
                {c.drawing && (
                  <button
                    type="button"
                    className="text-rose-600 hover:underline"
                    aria-pressed={shownDrawingId === c.id}
                    onClick={() => onShowDrawing(shownDrawingId === c.id ? null : c)}
                  >
                    {shownDrawingId === c.id ? 'Ẩn nét vẽ' : 'Xem nét vẽ'}
                  </button>
                )}
                {c.mine && album.selectionOpen && (
                  <button
                    type="button"
                    className="text-neutral-500 hover:text-red-600"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(c.id)}
                  >
                    Xoá
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      {album.selectionOpen ? (
        <form
          className="flex flex-col gap-2.5 border-t border-neutral-100 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!album.me) onNeedName();
            else if (canSend) create.mutate();
          }}
        >
          {album.tagPresets.length > 0 && (
            <div className="flex flex-wrap gap-1" role="group" aria-label="Góp ý nhanh">
              {album.tagPresets.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tags.includes(t)}
                  onClick={() => toggleTag(t)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    tags.includes(t) ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          <textarea
            aria-label="Nội dung góp ý"
            className={`${input} min-h-16 resize-none text-sm`}
            placeholder="Góp ý chỉnh sửa cho ảnh này…"
            value={body}
            maxLength={COMMENT_BODY_MAX}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              className={btn.ghost}
              aria-pressed={draft.active}
              onClick={() => onDraftChange({ ...draft, active: !draft.active })}
            >
              <PencilIcon width={16} height={16} /> {draft.active ? 'Xong vẽ' : 'Vẽ lên ảnh'}
            </button>
            {draft.strokes.length > 0 && (
              <>
                <button
                  type="button"
                  className={btn.ghost}
                  aria-label="Hoàn tác nét vẽ"
                  onClick={() => onDraftChange({ ...draft, strokes: draft.strokes.slice(0, -1) })}
                >
                  <UndoIcon width={16} height={16} />
                </button>
                <button
                  type="button"
                  className={btn.ghost}
                  aria-label="Xoá hết nét vẽ"
                  onClick={() => onDraftChange({ ...draft, strokes: [] })}
                >
                  <TrashIcon width={16} height={16} />
                </button>
                <span className="text-xs text-neutral-500">
                  {draft.strokes.length}/{DRAWING_STROKES_MAX} nét
                </span>
              </>
            )}
            <button type="submit" className={`${btn.primary} ml-auto py-2`} disabled={!canSend}>
              {create.isPending ? 'Đang gửi…' : 'Gửi góp ý'}
            </button>
          </div>
        </form>
      ) : (
        <p className="border-t border-neutral-100 px-5 py-4 text-sm text-neutral-400">Album đã khoá, không thêm góp ý được.</p>
      )}
    </section>
  );
}

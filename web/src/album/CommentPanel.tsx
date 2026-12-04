import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { COMMENT_BODY_MAX, DRAWING_STROKES_MAX, type Comment, type PublicAlbum } from '@proofing/shared';
import { albumKey, commentsKey, publicApi } from '../api/public';
import { ApiError, errorMessage } from '../api/http';
import { Avatar } from '../ui/Avatar';
import { ChatIcon, CloseIcon, PencilIcon, SendIcon, TrashIcon, UndoIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useNow } from '../ui/use-now';
import { formatDateTime, timeAgo } from './deadline';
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
  onClose: () => void;
}

export function CommentPanel(props: CommentPanelProps) {
  const { token, album, photoId, draft, onDraftChange, shownDrawingId, onShowDrawing, onNeedName, onClose } = props;
  const now = useNow(60_000);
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
      <header className="flex items-center gap-2 border-b border-neutral-100 px-5 py-3.5">
        <h2 className="text-base font-semibold text-neutral-900">Góp ý</h2>
        {comments.data && comments.data.length > 0 && <span className="text-sm text-neutral-400">{comments.data.length}</span>}
        <button
          type="button"
          aria-label="Đóng góp ý"
          className="ml-auto rounded-full p-1.5 text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900"
          onClick={onClose}
        >
          <CloseIcon width={18} height={18} />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {comments.isPending && <p className="text-sm text-neutral-400">Đang tải góp ý…</p>}
        {comments.isError && <p className="text-sm text-red-600">{errorMessage(comments.error)}</p>}
        {comments.data?.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <ChatIcon width={32} height={32} strokeWidth={1.5} className="text-neutral-300" />
            <p className="text-sm text-neutral-400">Chưa có góp ý cho ảnh này.</p>
          </div>
        )}
        {/* Kiểu bình luận Facebook: avatar bên trái, tên + nội dung trong bong bóng xám, thao tác nằm dưới bong bóng. */}
        <ul className="flex flex-col gap-3.5">
          {comments.data?.map((c) => {
            const studio = c.author.kind === 'studio';
            return (
              <li key={c.id} className="flex gap-2 text-sm">
                <Avatar name={c.author.name} dark={studio} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="inline-block max-w-full rounded-xl bg-neutral-100 px-3 py-2">
                    <p className="flex items-center gap-1.5 text-[13px] font-semibold leading-tight text-neutral-900">
                      {c.author.name}
                      {studio && (
                        <span className="rounded bg-neutral-900 px-1 py-px text-[10px] font-semibold uppercase tracking-wide text-white">
                          Studio
                        </span>
                      )}
                    </p>
                    {c.body && <p className="mt-0.5 whitespace-pre-wrap break-words leading-snug text-neutral-800">{c.body}</p>}
                    {c.tags.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {c.tags.map((t) => (
                          <span key={t} className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-neutral-700 ring-1 ring-neutral-200">
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                    {!c.body && c.tags.length === 0 && c.drawing && (
                      <p className="mt-0.5 flex items-center gap-1 text-neutral-500">
                        <PencilIcon width={13} height={13} /> Khoanh vùng trên ảnh
                      </p>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-3 pl-3 text-xs font-semibold text-neutral-500">
                    <time dateTime={c.createdAt} title={formatDateTime(c.createdAt)}>
                      {timeAgo(c.createdAt, now)}
                    </time>
                    {c.drawing && (
                      <button
                        type="button"
                        className="hover:text-neutral-900 hover:underline"
                        aria-pressed={shownDrawingId === c.id}
                        onClick={() => onShowDrawing(shownDrawingId === c.id ? null : c)}
                      >
                        {shownDrawingId === c.id ? 'Ẩn nét vẽ' : 'Xem nét vẽ'}
                      </button>
                    )}
                    {c.mine && album.selectionOpen && (
                      <button type="button" className="hover:text-red-600 hover:underline" disabled={remove.isPending} onClick={() => remove.mutate(c.id)}>
                        Xoá
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {album.selectionOpen ? (
        <form
          className="flex flex-col gap-2.5 border-t border-neutral-100 px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!album.me) onNeedName();
            else if (canSend) create.mutate();
          }}
        >
          {album.tagPresets.length > 0 && (
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]" role="group" aria-label="Góp ý nhanh">
              {album.tagPresets.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tags.includes(t)}
                  onClick={() => toggleTag(t)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                    tags.includes(t) ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          {draft.strokes.length > 0 && (
            <div className="flex items-center gap-1 text-xs text-neutral-500">
              <span>
                {draft.strokes.length}/{DRAWING_STROKES_MAX} nét
              </span>
              <button
                type="button"
                className="rounded-full p-1.5 hover:bg-neutral-100"
                aria-label="Hoàn tác nét vẽ"
                onClick={() => onDraftChange({ ...draft, strokes: draft.strokes.slice(0, -1) })}
              >
                <UndoIcon width={15} height={15} />
              </button>
              <button
                type="button"
                className="rounded-full p-1.5 hover:bg-neutral-100"
                aria-label="Xoá hết nét vẽ"
                onClick={() => onDraftChange({ ...draft, strokes: [] })}
              >
                <TrashIcon width={15} height={15} />
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            {album.me ? <Avatar name={album.me.displayName} size={40} /> : null}
            {/* Ô nhập kiểu khung chat: 1 dòng cao đúng bằng nút gửi nên chữ gợi ý nằm giữa; gõ dài thì tự cao lên. */}
            <div className="flex min-w-0 flex-1 items-end rounded-xl bg-neutral-100 pl-3.5 pr-1 focus-within:bg-neutral-50 focus-within:ring-1 focus-within:ring-neutral-300">
              <textarea
                aria-label="Nội dung góp ý"
                rows={1}
                className="block max-h-32 min-h-10 flex-1 resize-none bg-transparent py-2.5 text-sm leading-5 outline-none [field-sizing:content] placeholder:text-neutral-500"
                placeholder="Viết góp ý… (Enter để gửi)"
                value={body}
                maxLength={COMMENT_BODY_MAX}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => {
                  // Enter gửi như khung chat; Shift+Enter xuống dòng; đang gõ dấu tiếng Việt (IME) thì Enter là chốt chữ.
                  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }}
              />
              <button
                type="submit"
                aria-label="Gửi góp ý"
                title="Gửi"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-rose-500 transition hover:bg-rose-50 disabled:text-neutral-300 disabled:hover:bg-transparent"
                disabled={!canSend}
              >
                <SendIcon width={19} height={19} className={create.isPending ? 'animate-pulse' : ''} />
              </button>
            </div>
          </div>
        </form>
      ) : (
        <p className="border-t border-neutral-100 px-5 py-4 text-sm text-neutral-400">Album đã khoá, không thêm góp ý được.</p>
      )}
    </section>
  );
}

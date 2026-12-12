import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { COMMENT_BODY_MAX, DRAWING_STROKES_MAX, type Comment, type PublicAlbum } from '@trap-anh/shared';
import { albumKey, commentsKey, publicApi } from '../api/public';
import { ApiError, errorMessage } from '../api/http';
import { CommentComposer, CommentHeader, CommentItem, CommentsEmpty } from '../ui/comments/Comments';
import { TrashIcon, UndoIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useNow } from '../ui/use-now';
import type { Point } from './drawing';

export interface DraftDrawing {
  active: boolean;
  strokes: Point[][];
}

interface CommentPanelProps {
  token: string;
  album: PublicAlbum;
  photoId: string;
  focusCommentId: string | null;
  draft: DraftDrawing;
  onDraftChange: (d: DraftDrawing) => void;
  shownDrawingId: string | null;
  onShowDrawing: (comment: Comment | null) => void;
  onNeedName: () => void;
  onClose: () => void;
}

export function CommentPanel(props: CommentPanelProps) {
  const { token, album, photoId, focusCommentId, draft, onDraftChange, shownDrawingId, onShowDrawing, onNeedName, onClose } = props;
  const now = useNow(60_000);
  const qc = useQueryClient();
  const toast = useToast();
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const focusItem = useRef<HTMLLIElement>(null);

  const comments = useQuery({
    queryKey: commentsKey(token, photoId),
    queryFn: ({ signal }) => publicApi.comments(token, photoId, signal),
  });
  const authors = new Map(comments.data?.map((c) => [c.id, c.author.name]));
  const focused = comments.data?.find((c) => c.id === focusCommentId);
  useEffect(() => {
    if (focused) focusItem.current?.scrollIntoView?.({ block: 'nearest' });
  }, [focused]);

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
    onSuccess: refresh,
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
      <CommentHeader count={comments.data?.length ?? 0} onClose={onClose} />

      <div className="min-h-0 flex-1 overflow-y-auto px-5 [&>*:first-child]:mt-4 [&>*:last-child]:mb-4">
        {comments.isPending && <p className="text-sm text-neutral-400">Đang tải góp ý…</p>}
        {comments.isError && <p className="text-sm text-error">{errorMessage(comments.error)}</p>}
        {comments.data?.length === 0 && <CommentsEmpty />}
        <ul className="flex flex-col gap-3.5">
          {comments.data?.map((c) => (
            <CommentItem
              key={c.id}
              comment={c}
              now={now}
              drawingShown={shownDrawingId === c.id}
              onToggleDrawing={() => onShowDrawing(shownDrawingId === c.id ? null : c)}
              onDelete={c.mine && album.selectionOpen ? () => remove.mutate(c.id) : undefined}
              deleting={remove.isPending}
              replyToName={c.replyToId ? authors.get(c.replyToId) : undefined}
              highlighted={c.id === focusCommentId}
              itemRef={c.id === focusCommentId ? focusItem : undefined}
            />
          ))}
        </ul>
      </div>

      {album.selectionOpen ? (
        <form
          className="flex min-h-0 flex-col gap-2.5 overflow-y-auto border-t border-neutral-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          onSubmit={(e) => {
            e.preventDefault();
            if (!album.me) onNeedName();
            else if (canSend) create.mutate(undefined, {
              // Chỉ xoá nháp nếu khung góp ý của ảnh này vẫn đang mở.
              onSuccess: () => {
                setBody('');
                setTags([]);
                onDraftChange({ active: false, strokes: [] });
              },
            });
          }}
        >
          {album.tagPresets.length > 0 && (
            <div className="-mx-4 flex shrink-0 gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]" role="group" aria-label="Góp ý nhanh">
              {album.tagPresets.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tags.includes(t)}
                  onClick={() => toggleTag(t)}
                  className={`shrink-0 rounded-button px-3 py-1 text-xs font-medium transition ${
                    tags.includes(t) ? 'bg-primary-fill text-on-primary-fill' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          {draft.strokes.length > 0 && (
            <div className="flex shrink-0 items-center gap-1 text-xs text-neutral-500">
              <span>
                {draft.strokes.length}/{DRAWING_STROKES_MAX} nét
              </span>
              <button
                type="button"
                className="rounded-button p-1.5 hover:bg-neutral-100"
                aria-label="Hoàn tác nét vẽ"
                onClick={() => onDraftChange({ ...draft, strokes: draft.strokes.slice(0, -1) })}
              >
                <UndoIcon width={15} height={15} />
              </button>
              <button
                type="button"
                className="rounded-button p-1.5 hover:bg-neutral-100"
                aria-label="Xoá hết nét vẽ"
                onClick={() => onDraftChange({ ...draft, strokes: [] })}
              >
                <TrashIcon width={15} height={15} />
              </button>
            </div>
          )}
          <CommentComposer
            label="Nội dung góp ý"
            placeholder="Viết góp ý… (Enter để gửi)"
            value={body}
            maxLength={COMMENT_BODY_MAX}
            onChange={setBody}
            canSend={canSend}
            sending={create.isPending}
            authorName={album.me?.displayName}
          />
        </form>
      ) : (
        <p className="border-t border-neutral-100 px-5 py-4 text-sm text-neutral-400">Album đã khoá, không thêm góp ý được.</p>
      )}
    </section>
  );
}

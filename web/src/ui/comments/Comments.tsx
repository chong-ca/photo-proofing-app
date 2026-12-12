import type { ReactNode, Ref } from 'react';
import type { Comment } from '@trap-anh/shared';
import { formatDateTime, timeAgo } from '../../album/deadline';
import { Avatar } from '../Avatar';
import { ChatIcon, CloseIcon, PencilIcon, SendIcon } from '../icons';

/** Khung góp ý dùng chung cho trang khách và trang studio: cùng kiểu bình luận, cùng ô nhập kiểu khung chat. */

export function CommentHeader({ count, onClose }: { count: number; onClose: () => void }) {
  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-neutral-100 px-5 py-[clamp(0.375rem,calc(var(--viewer-height,100dvh)*0.04),0.875rem)]">
      <h2 className="text-base font-semibold text-neutral-900">Góp ý</h2>
      {count > 0 && <span className="text-sm text-neutral-400">{count}</span>}
      <button
        type="button"
        aria-label="Đóng góp ý"
        className="ml-auto rounded-button p-1.5 text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900"
        onClick={onClose}
      >
        <CloseIcon width={18} height={18} />
      </button>
    </header>
  );
}

export function CommentsEmpty() {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <ChatIcon width={32} height={32} strokeWidth={1.5} className="text-neutral-300" />
      <p className="text-sm text-neutral-400">Chưa có góp ý cho ảnh này.</p>
    </div>
  );
}

interface CommentItemProps {
  comment: Comment;
  now: number;
  drawingShown: boolean;
  onToggleDrawing?: (() => void) | undefined;
  /** Bỏ trống thì không có nút Xoá. */
  onDelete?: (() => void) | undefined;
  onReply?: (() => void) | undefined;
  replying?: boolean;
  replyToName?: string | undefined;
  highlighted?: boolean;
  itemRef?: Ref<HTMLLIElement> | undefined;
  deleting?: boolean;
  extraActions?: ReactNode;
}

/** Kiểu bình luận Facebook: avatar bên trái, tên + nội dung trong bong bóng xám, thao tác nằm dưới bong bóng. */
export function CommentItem({
  comment: c, now, drawingShown, onToggleDrawing, onDelete, deleting = false,
  onReply, replying = false, replyToName, highlighted = false, itemRef, extraActions,
}: CommentItemProps) {
  const studio = c.author.kind === 'studio';
  return (
    <li ref={itemRef} className={`flex gap-2 text-sm ${highlighted ? 'rounded-panel bg-amber-50 p-2 ring-1 ring-amber-200' : ''}`}>
      <Avatar name={c.author.name} dark={studio} size={32} />
      <div className="min-w-0 flex-1">
        <div className="inline-block max-w-full rounded-panel bg-neutral-100 px-3 py-2">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold leading-tight text-neutral-900">
            {c.author.name}
            {studio && (
              <span className="rounded bg-neutral-900 px-1 py-px text-[10px] font-semibold uppercase tracking-wide text-white">Studio</span>
            )}
          </p>
          {replyToName && <p className="mt-1 text-xs text-neutral-500">Trả lời {replyToName}</p>}
          {c.body && <p className="mt-0.5 whitespace-pre-wrap break-words leading-snug text-neutral-800">{c.body}</p>}
          {c.tags.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {c.tags.map((t) => (
                <span key={t} className="rounded-sm bg-surface px-2 py-0.5 text-xs font-medium text-neutral-700 ring-1 ring-neutral-200">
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
        <div className="mt-1 flex flex-wrap items-center gap-x-3 pl-3 text-xs font-semibold text-neutral-500">
          <time dateTime={c.createdAt} title={formatDateTime(c.createdAt)}>
            {timeAgo(c.createdAt, now)}
          </time>
          {c.drawing && (
            <button type="button" disabled={!onToggleDrawing} className="enabled:hover:text-neutral-900 enabled:hover:underline" aria-pressed={drawingShown} onClick={onToggleDrawing}>
              {drawingShown ? 'Ẩn nét vẽ' : 'Xem nét vẽ'}
            </button>
          )}
          {onReply && (
            <button type="button" className="min-h-8 hover:text-neutral-900 hover:underline" aria-pressed={replying} onClick={onReply}>
              Trả lời
            </button>
          )}
          {onDelete && (
            <button type="button" className="hover:text-error hover:underline" disabled={deleting} onClick={onDelete}>
              Xoá
            </button>
          )}
          {extraActions}
        </div>
      </div>
    </li>
  );
}

interface CommentComposerProps {
  label: string;
  placeholder: string;
  value: string;
  maxLength: number;
  onChange: (value: string) => void;
  canSend: boolean;
  sending: boolean;
  /** Tên người đang viết, để hiện avatar bên trái ô nhập. */
  authorName?: string | undefined;
}

/** Ô nhập kiểu khung chat, nằm trong một <form>: Enter gửi (requestSubmit), Shift+Enter xuống dòng. */
export function CommentComposer({ label, placeholder, value, maxLength, onChange, canSend, sending, authorName }: CommentComposerProps) {
  return (
    <div className="flex min-w-0 shrink-0 items-end gap-2">
      {authorName ? <Avatar name={authorName} size={40} /> : null}
      {/* 1 dòng cao đúng bằng nút gửi nên chữ gợi ý nằm giữa; gõ dài thì tự cao lên. */}
      <div className="flex min-w-0 flex-1 items-end rounded-field bg-neutral-100 pl-3.5 pr-1 focus-within:bg-neutral-50 focus-within:ring-1 focus-within:ring-neutral-300">
        <textarea
          aria-label={label}
          rows={1}
          className="block max-h-[min(8rem,max(2.5rem,calc(var(--viewer-height,100dvh)*0.25)))] min-h-10 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-5 outline-none [field-sizing:content] placeholder:text-neutral-500 md:text-sm pointer-coarse:text-base"
          placeholder={placeholder}
          value={value}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            // Đang gõ dấu tiếng Việt (IME) thì Enter là chốt chữ, không phải gửi.
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }}
        />
        <button
          type="submit"
          aria-label="Gửi góp ý"
          title="Gửi"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-button text-primary transition hover:bg-primary-soft disabled:text-neutral-300 disabled:hover:bg-transparent"
          disabled={!canSend}
        >
          <SendIcon width={19} height={19} className={sending ? 'animate-pulse' : ''} />
        </button>
      </div>
    </div>
  );
}

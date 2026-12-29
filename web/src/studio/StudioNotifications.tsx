import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { NotificationCursor, StudioNotification } from '@trap-anh/shared';
import { formatDateTime } from '../album/deadline';
import { errorMessage } from '../api/http';
import { notificationsApi, notificationsKey } from '../api/notifications';
import { albumCommentsKey, albumKey } from '../api/studio';
import { btn } from '../ui/button';
import { BellIcon, ChatIcon, CheckIcon, ChevronDownIcon, CloseIcon, ImageIcon, UndoIcon, WarningIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useResponsiveDialog } from '../ui/useResponsiveDialog';
import { STORAGE_CLEANUP_LABEL } from './status';

export function StudioNotifications({ readOnly = false }: { readOnly?: boolean | undefined }) {
  const menu = useResponsiveDialog();
  const titleId = `${menu.dialog.id}-title`;
  const qc = useQueryClient();
  const toast = useToast();
  const inbox = useInfiniteQuery({
    queryKey: notificationsKey,
    initialPageParam: null as NotificationCursor | null,
    queryFn: ({ pageParam, signal }) => notificationsApi.list(pageParam, signal),
    getNextPageParam: (last) => last.nextCursor,
    refetchInterval: 45_000,
    refetchOnWindowFocus: 'always',
  });
  const markRead = useMutation({
    mutationFn: notificationsApi.markRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationsKey }),
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const unread = inbox.data?.pages[0]?.unreadCount ?? 0;
  // Giữ bản mới nhất nếu một nhóm góp ý đổi thứ tự giữa hai lượt tải trang.
  const items = new Map<string, StudioNotification>();
  for (const page of inbox.data?.pages ?? []) {
    for (const item of page.items) {
      const previous = items.get(item.key);
      if (!previous || previous.revision < item.revision) items.set(item.key, item);
    }
  }

  return (
    <>
      <button
        {...menu.trigger}
        type="button"
        data-studio-guide="notifications"
        className="relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-button text-neutral-700 transition-colors hover:text-primary aria-expanded:text-primary"
        aria-label={unread ? `Thông báo (${unread} chưa đọc)` : 'Thông báo'}
        onClick={() => {
          menu.trigger.onClick();
          void inbox.refetch();
        }}
      >
        <BellIcon width={22} height={22} />
        {unread > 0 && (
          <span aria-hidden="true" className="absolute top-0.5 right-0 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white ring-2 ring-surface">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <dialog
        {...menu.dialog}
        aria-labelledby={titleId}
        className="fixed inset-auto top-[calc(env(safe-area-inset-top)+4rem)] right-[max(0.75rem,env(safe-area-inset-right),calc((100vw-80rem)/2+1rem))] m-0 max-h-[min(36rem,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-5rem))] w-[calc(100%-1.5rem-env(safe-area-inset-left)-env(safe-area-inset-right))] max-w-96 overflow-hidden rounded-panel border border-neutral-200 bg-surface text-neutral-900 shadow-xl backdrop:bg-[#0a0a0a]/10 open:flex open:flex-col sm:right-[calc(3.25rem+max(calc(1rem+env(safe-area-inset-right)),calc((100vw-80rem)/2+1rem)))]"
      >
        <div className="shrink-0 border-b border-neutral-100 px-4 pt-2 pb-2">
          <div className="flex items-center justify-between gap-2">
            <h2 id={titleId} className="text-2xl font-bold tracking-tight">Thông báo</h2>
            <button type="button" aria-label="Đóng thông báo" onClick={menu.close} className="grid size-11 cursor-pointer place-items-center rounded-full text-neutral-600 hover:bg-neutral-100">
              <CloseIcon />
            </button>
          </div>
          {unread > 0 && !readOnly && (
            <button
              type="button"
              className={`${btn.ghost} min-h-9 text-blue-700 hover:bg-blue-50`}
              disabled={markRead.isPending}
              onClick={() => markRead.mutate(null)}
            >
              <CheckIcon width={16} height={16} /> Đánh dấu tất cả đã đọc
            </button>
          )}
        </div>
        <div className="min-h-0 space-y-2 overflow-y-auto overscroll-contain p-2">
          {inbox.isPending && <p role="status" className="text-sm text-neutral-500">Đang tải thông báo…</p>}
          {inbox.isError && (
            <div className="grid justify-items-start gap-2">
              <p role="alert" className="text-sm text-neutral-600">Không tải được thông báo.</p>
              <button type="button" className={btn.secondary} onClick={() => void inbox.refetch()}><UndoIcon width={16} height={16} /> Thử lại</button>
            </div>
          )}
          {inbox.isSuccess && items.size === 0 && <p className="px-3 py-5 text-center text-sm text-neutral-500">Chưa có thông báo.</p>}
          {items.size > 0 && (
            <ul className="space-y-1">
              {[...items.values()].map((item) => (
                <li key={item.key}>
                  <Link
                    to={notificationPath(item)}
                    onClick={(event) => {
                      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                      if (item.unread && !readOnly) markRead.mutate({ key: item.key, revision: item.revision });
                      void qc.invalidateQueries({ queryKey: albumKey(item.albumId) });
                      if (item.kind === 'COMMENT') void qc.invalidateQueries({ queryKey: albumCommentsKey(item.albumId) });
                      menu.close();
                    }}
                    className={`flex items-start gap-3 rounded-field p-2.5 text-sm transition-colors focus-visible:outline-offset-[-2px] ${item.unread ? 'bg-blue-50/80 hover:bg-blue-100/70' : 'hover:bg-neutral-100'}`}
                  >
                    <NotificationIcon kind={item.kind} />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-semibold">{item.albumTitle}</span>
                      <span className="mt-0.5 block break-words text-neutral-700">{notificationText(item)}</span>
                      {item.kind === 'STORAGE' && <span className="mt-1 block font-medium underline">Gia hạn lưu trữ</span>}
                      <time className={`mt-1 block text-xs ${item.unread ? 'font-semibold text-blue-700' : 'text-neutral-500'}`} dateTime={item.occurredAt}>
                        {formatDateTime(item.occurredAt)}
                      </time>
                    </span>
                    {item.unread && (
                      <span className="mt-2 size-2 shrink-0 rounded-full bg-blue-600">
                        <span className="sr-only">Chưa đọc</span>
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {inbox.hasNextPage && (
            <button
              type="button"
              className={`${btn.secondary} w-full`}
              disabled={inbox.isFetching}
              onClick={() => void inbox.fetchNextPage()}
            >
              <ChevronDownIcon width={16} height={16} /> {inbox.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm'}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}

function notificationPath(item: StudioNotification): string {
  const params = new URLSearchParams();
  if (item.kind === 'STORAGE') {
    params.set('tab', 'settings');
  } else {
    params.set('tab', 'photos');
    if (item.kind === 'SUBMITTED') params.set('filter', 'picked');
    if (item.kind === 'COMMENT') {
      params.set('filter', 'commented');
      if (item.photoId) {
        params.set('photo', item.photoId);
        params.set('comments', '1');
      }
    }
  }
  return `/studio/albums/${item.albumId}?${params}`;
}

function notificationText(item: StudioNotification): string {
  switch (item.kind) {
    case 'EXTRA_PHOTOS': return `Khách yêu cầu thêm ${item.pickedCount} ảnh`;
    case 'SUBMITTED': return item.pickedCount > 0 ? `Khách đã chốt ${item.pickedCount} ảnh` : 'Khách đã chốt ảnh in';
    case 'COMMENT': return item.fileName ? `Góp ý mới nhất ở ${item.fileName}` : 'Khách đã góp ý trong album';
    case 'STORAGE': return `${STORAGE_CLEANUP_LABEL.scheduled} từ ${formatDateTime(item.eligibleAt)}`;
  }
}

const notificationIcons = {
  SUBMITTED: [CheckIcon, 'bg-emerald-100 text-emerald-700'],
  COMMENT: [ChatIcon, 'bg-blue-100 text-blue-700'],
  EXTRA_PHOTOS: [ImageIcon, 'bg-violet-100 text-violet-700'],
  STORAGE: [WarningIcon, 'bg-amber-100 text-amber-800'],
} as const;

function NotificationIcon({ kind }: { kind: StudioNotification['kind'] }) {
  const [Icon, color] = notificationIcons[kind];
  return (
    <span className={`grid size-11 shrink-0 place-items-center rounded-full ${color}`}>
      <Icon />
    </span>
  );
}

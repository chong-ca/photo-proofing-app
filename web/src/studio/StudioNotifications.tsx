import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { NotificationCursor, StudioNotification } from '@trap-anh/shared';
import { formatDateTime } from '../album/deadline';
import { errorMessage } from '../api/http';
import { notificationsApi, notificationsKey } from '../api/notifications';
import { albumCommentsKey, albumKey } from '../api/studio';
import { btn } from '../ui/button';
import { BellIcon, ChatIcon, CheckIcon, WarningIcon } from '../ui/icons';
import { SideMenu } from '../ui/SideMenu';
import { useToast } from '../ui/toast';
import { useResponsiveDialog } from '../ui/useResponsiveDialog';
import { STORAGE_CLEANUP_LABEL } from './status';

export function StudioNotifications({ buttonClassName }: { buttonClassName: string }) {
  const menu = useResponsiveDialog();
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
        className={`relative ${buttonClassName}`}
        aria-label={unread ? `Thông báo (${unread} chưa đọc)` : 'Thông báo'}
        onClick={() => {
          menu.trigger.onClick();
          void inbox.refetch();
        }}
      >
        <BellIcon />
        {unread > 0 && (
          <span aria-hidden="true" className="absolute -top-0.5 -right-1 grid h-5 min-w-5 place-items-center rounded-sm bg-primary px-1 text-[11px] font-semibold text-on-primary ring-2 ring-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <SideMenu
        menu={menu}
        title="Thông báo"
        closeLabel="Đóng thông báo"
        className="side-menu--right bg-white text-neutral-900"
        closeClassName={buttonClassName}
      >
        {unread > 0 && (
          <button
            type="button"
            className={`${btn.ghost} min-h-11 self-start disabled:opacity-50`}
            disabled={markRead.isPending}
            onClick={() => markRead.mutate(null)}
          >
            <CheckIcon width={16} height={16} /> Đánh dấu tất cả đã đọc
          </button>
        )}
        {inbox.isPending && <p role="status" className="text-sm text-neutral-500">Đang tải thông báo…</p>}
        {inbox.isError && (
          <div className="grid justify-items-start gap-2">
            <p role="alert" className="text-sm text-neutral-600">Không tải được thông báo.</p>
            <button type="button" className={btn.secondary} onClick={() => void inbox.refetch()}>Thử lại</button>
          </div>
        )}
        {inbox.isSuccess && items.size === 0 && <p className="text-sm text-neutral-500">Chưa có thông báo.</p>}
        {items.size > 0 && (
          <ul className="space-y-1">
            {[...items.values()].map((item) => (
              <li key={item.key}>
                <Link
                  to={notificationPath(item)}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                    if (item.unread) markRead.mutate({ key: item.key, revision: item.revision });
                    void qc.invalidateQueries({ queryKey: albumKey(item.albumId) });
                    if (item.kind === 'COMMENT') void qc.invalidateQueries({ queryKey: albumCommentsKey(item.albumId) });
                    menu.close();
                  }}
                  className={`flex gap-3 rounded-panel p-3 text-sm hover:bg-neutral-100 ${item.unread ? 'bg-neutral-50' : ''}`}
                >
                  <NotificationIcon kind={item.kind} />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold">{item.albumTitle}</span>
                    <span className="mt-0.5 block break-words text-neutral-700">{notificationText(item)}</span>
                    {item.kind === 'STORAGE' && <span className="mt-1 block font-medium underline">Gia hạn lưu trữ</span>}
                    <time className="mt-1 block text-xs text-neutral-500" dateTime={item.occurredAt}>
                      {formatDateTime(item.occurredAt)}
                    </time>
                  </span>
                  {item.unread && (
                    <span className="mt-2 size-2 shrink-0 rounded-full bg-primary">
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
            className={btn.secondary}
            disabled={inbox.isFetching}
            onClick={() => void inbox.fetchNextPage()}
          >
            {inbox.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm'}
          </button>
        )}
      </SideMenu>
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
    case 'EXTRA_PHOTOS': return `Khách yêu cầu mua thêm ${item.pickedCount} ảnh`;
    case 'SUBMITTED': return `Khách đã chốt ${item.pickedCount} ảnh`;
    case 'COMMENT': return item.fileName ? `Góp ý mới nhất ở ${item.fileName}` : 'Khách đã góp ý trong album';
    case 'STORAGE': return `${STORAGE_CLEANUP_LABEL.scheduled} từ ${formatDateTime(item.eligibleAt)}`;
  }
}

function NotificationIcon({ kind }: { kind: StudioNotification['kind'] }) {
  const Icon = kind === 'SUBMITTED' ? CheckIcon : kind === 'COMMENT' ? ChatIcon : WarningIcon;
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-button ${kind === 'STORAGE' ? 'bg-amber-100 text-amber-800' : 'bg-neutral-100 text-neutral-700'}`}>
      <Icon width={18} height={18} />
    </span>
  );
}

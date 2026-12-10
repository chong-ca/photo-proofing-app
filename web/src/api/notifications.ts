import { studioNotificationsSchema, type NotificationCursor, type ReadNotification } from '@trap-anh/shared';
import { api } from './http';

const path = '/api/studio/notifications';
export const notificationsKey = ['studio-notifications'] as const;

export const notificationsApi = {
  list: (cursor: NotificationCursor | null, signal?: AbortSignal) =>
    api(cursor ? `${path}?${new URLSearchParams(cursor)}` : path, { schema: studioNotificationsSchema, signal }),
  markRead: (item: ReadNotification | null) => item
    ? api(`${path}/read`, { method: 'POST', body: item })
    : api(`${path}/read-all`, { method: 'POST' }),
};

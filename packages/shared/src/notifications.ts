import { z } from 'zod';

const notificationKey = z.string().min(1).max(100);
const item = z.object({
  key: notificationKey,
  revision: z.int().min(1).max(2_147_483_647),
  albumId: z.string(),
  albumTitle: z.string(),
  occurredAt: z.iso.datetime(),
  unread: z.boolean(),
});

export const studioNotificationSchema = z.discriminatedUnion('kind', [
  item.extend({ kind: z.literal('SUBMITTED'), pickedCount: z.int().nonnegative() }),
  item.extend({ kind: z.literal('EXTRA_PHOTOS'), pickedCount: z.int().positive() }),
  item.extend({ kind: z.literal('COMMENT'), photoId: z.string().nullable(), fileName: z.string().nullable() }),
  item.extend({ kind: z.literal('STORAGE'), eligibleAt: z.iso.datetime() }),
]);
export type StudioNotification = z.infer<typeof studioNotificationSchema>;

export const notificationCursorSchema = z.object({
  before: z.iso.datetime(),
  key: notificationKey,
});
export type NotificationCursor = z.infer<typeof notificationCursorSchema>;

export const studioNotificationsSchema = z.object({
  items: studioNotificationSchema.array(),
  unreadCount: z.int().nonnegative(),
  nextCursor: notificationCursorSchema.nullable(),
});
export type StudioNotifications = z.infer<typeof studioNotificationsSchema>;

export const readNotificationSchema = item.pick({ key: true, revision: true });
export type ReadNotification = z.infer<typeof readNotificationSchema>;

import { Injectable } from '@nestjs/common';
import {
  STORAGE_NOTICE_MS,
  STORAGE_RETENTION_MS,
  type NotificationCursor,
  type ReadNotification,
  type SessionUser,
  type StudioNotification,
  type StudioNotifications,
} from '@trap-anh/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const PAGE_SIZE = 30;

type InboxRow = {
  key: string;
  revision: number;
  albumId: string;
  albumTitle: string;
  occurredAt: Date;
  unread: boolean;
} & (
  | { kind: 'SUBMITTED' | 'EXTRA_PHOTOS'; pickedCount: number }
  | { kind: 'COMMENT'; photoId: string | null; fileName: string | null }
  | { kind: 'STORAGE'; eligibleAt: Date }
);

@Injectable()
export class StudioNotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: SessionUser, cursor?: NotificationCursor, now = new Date()): Promise<StudioNotifications> {
    const before = cursor
      ? Prisma.sql`WHERE (inbox.occurred_at, inbox.key) < (${new Date(cursor.before)}, ${cursor.key})`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<({ unreadCount: number } & (InboxRow | { key: null }))[]>`
      WITH inbox AS (
        SELECT active.*, coalesce(receipt.revision, 0) < active.revision AS unread
        FROM (${activeNotifications(user.studio.id, now)}) AS active
        LEFT JOIN studio_notification_read AS receipt ON receipt.notification_key = active.key
          AND receipt.user_id = ${user.id}::uuid
      ),
      unread AS (
        SELECT count(*)::int AS total FROM inbox WHERE unread
      ), page AS (
        SELECT * FROM inbox
        ${before}
        ORDER BY inbox.occurred_at DESC, inbox.key DESC
        LIMIT ${PAGE_SIZE + 1}
      )
      SELECT unread.total AS "unreadCount", page.key, page.revision, page.album_id AS "albumId",
        page.album_title AS "albumTitle", page.occurred_at AS "occurredAt",
        page.kind, page.unread, page.picked_count AS "pickedCount", page.photo_id AS "photoId",
        page.file_name AS "fileName", page.eligible_at AS "eligibleAt"
      FROM unread LEFT JOIN page ON TRUE
      ORDER BY page.occurred_at DESC, page.key DESC`;
    const items = rows.filter((row) => row.key !== null).slice(0, PAGE_SIZE).map(toItem);
    const last = items.at(-1);
    return {
      items,
      unreadCount: rows[0]?.unreadCount ?? 0,
      nextCursor: last && rows.length > PAGE_SIZE ? { before: last.occurredAt, key: last.key } : null,
    };
  }

  async markRead(user: SessionUser, item?: ReadNotification, now = new Date()): Promise<void> {
    const match = item ? Prisma.sql`WHERE inbox.key = ${item.key} AND inbox.revision >= ${item.revision}` : Prisma.empty;
    // Chỉ đánh dấu phiên bản người dùng đã thấy khi bấm một mục. Góp ý đến sau vẫn hiện chưa đọc.
    const revision = item ? Prisma.sql`${item.revision}::int` : Prisma.sql`inbox.revision`;
    await this.prisma.$executeRaw`
      WITH inbox AS (${activeNotifications(user.studio.id, now)})
      INSERT INTO studio_notification_read (user_id, notification_key, album_id, revision)
      SELECT ${user.id}::uuid, inbox.key, inbox.album_id, ${revision}
      FROM inbox
      ${match}
      ORDER BY inbox.key
      ON CONFLICT (user_id, notification_key) DO UPDATE SET revision = excluded.revision
      WHERE studio_notification_read.revision < excluded.revision`;
  }
}

function activeNotifications(studioId: string, now: Date): Prisma.Sql {
  const retention = Prisma.sql`(${STORAGE_RETENTION_MS}::bigint * interval '1 millisecond')`;
  const notice = Prisma.sql`(${STORAGE_NOTICE_MS}::bigint * interval '1 millisecond')`;
  const cutoff = new Date(now.getTime() + STORAGE_NOTICE_MS);
  // Cùng mốc với cảnh báo trên chi tiết album. Khoá theo mốc xoá để một lần gia hạn
  // gỡ cảnh báo hiện tại và một lịch dọn mới có trạng thái chưa đọc riêng.
  return Prisma.sql`
    SELECT notification.id::text AS key, notification.revision, album.id AS album_id,
      album.title AS album_title, notification.occurred_at, notification.kind::text AS kind,
      notification.picked_count, photo.id AS photo_id, photo.file_name, NULL::timestamptz AS eligible_at
    FROM album
    JOIN studio_notification AS notification ON notification.album_id = album.id
    LEFT JOIN photo ON photo.id = notification.photo_id
    WHERE album.studio_id = ${studioId}::uuid
    UNION ALL
    SELECT 'storage:' || album.id || ':' || (extract(epoch FROM schedule.eligible_at) * 1000)::bigint,
      1, album.id, album.title, schedule.eligible_at - ${notice}, 'STORAGE', NULL, NULL, NULL, schedule.eligible_at
    FROM album
    CROSS JOIN LATERAL (
      SELECT greatest(greatest(album.storage_expires_at, album.updated_at) + ${retention},
        album.files_purge_notice_at + ${notice}) AS eligible_at
    ) AS schedule
    WHERE album.studio_id = ${studioId}::uuid AND album.files_purge_started_at IS NULL
      AND album.files_purged_at IS NULL AND album.storage_expires_at IS NOT NULL
      AND album.files_purge_notice_at IS NOT NULL AND schedule.eligible_at <= ${cutoff}`;
}

function toItem(row: InboxRow): StudioNotification {
  const item = {
    key: row.key,
    revision: row.revision,
    albumId: row.albumId,
    albumTitle: row.albumTitle,
    occurredAt: row.occurredAt.toISOString(),
    unread: row.unread,
  };
  switch (row.kind) {
    case 'STORAGE': return { ...item, kind: row.kind, eligibleAt: row.eligibleAt.toISOString() };
    case 'EXTRA_PHOTOS':
    case 'SUBMITTED': return { ...item, kind: row.kind, pickedCount: row.pickedCount };
    case 'COMMENT': return { ...item, kind: row.kind, photoId: row.photoId, fileName: row.fileName };
  }
}

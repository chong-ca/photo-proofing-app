import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { closedReason } from '../public/selection-state.js';
import { AlbumEmailSubscriptionsService } from './album-email-subscriptions.service.js';
import { AlbumEmailTransport, type AlbumMail } from './album-email.transport.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const RETRY_WINDOW = 23 * 60 * MINUTE;
const BATCH_SIZE = 25;
const PARALLEL_SENDS = 5;

const jobInclude = {
  subscription: { include: { album: true } },
  reply: { select: { photoId: true, replyTo: { select: { chooserId: true } } } },
} satisfies Prisma.AlbumEmailJobInclude;
type Job = Prisma.AlbumEmailJobGetPayload<{ include: typeof jobInclude }>;
type Reminder = 'SELECTION_DEADLINE' | 'STORAGE_DEADLINE';

@Injectable()
export class AlbumEmailWorker implements OnModuleDestroy {
  private readonly logger = new Logger(AlbumEmailWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly subscriptions: AlbumEmailSubscriptionsService,
    private readonly transport: AlbumEmailTransport,
  ) {}

  start(): void {
    if (!this.transport.origin || this.timer) return;
    const tick = () => void this.run().catch(() => this.logger.error('Lượt gửi email album bị lỗi.'));
    this.timer = setInterval(tick, MINUTE).unref();
    tick();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async run(fixedNow?: Date): Promise<void> {
    const origin = this.transport.origin;
    if (!origin || this.running) return;
    const now = fixedNow ?? new Date();
    this.running = true;
    try {
      await this.queueReminders('SELECTION_DEADLINE', now);
      await this.queueReminders('STORAGE_DEADLINE', now);
      await this.prisma.albumEmailJob.updateMany({
        where: { status: 'PENDING', expiresAt: { lte: now } }, data: { status: 'SKIPPED' },
      });
      const due = await this.prisma.albumEmailJob.findMany({
        where: { status: 'PENDING', nextAttemptAt: { lte: now } },
        orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
        take: BATCH_SIZE,
        select: { id: true, nextAttemptAt: true },
      });
      for (let i = 0; i < due.length; i += PARALLEL_SENDS) {
        await Promise.all(due.slice(i, i + PARALLEL_SENDS).map((job) => this.deliver(origin, job, fixedNow ?? new Date())));
      }
    } finally {
      this.running = false;
    }
  }

  private async queueReminders(kind: Reminder, now: Date): Promise<void> {
    const selection = kind === 'SELECTION_DEADLINE';
    const deadline = selection ? Prisma.sql`album.selection_deadline` : Prisma.sql`album.storage_expires_at`;
    const within = new Date(now.getTime() + (selection ? DAY : 7 * DAY));
    const open = selection ? Prisma.sql`AND album.status IN ('SENT', 'SELECTING') AND album.locked_at IS NULL` : Prisma.empty;
    await this.prisma.$executeRaw`
      INSERT INTO album_email_job
        (subscription_id, kind, dedupe_key, album_title, reference_at, created_at, next_attempt_at, expires_at)
      SELECT subscription.id, ${kind}::"AlbumEmailKind", event.key,
        album.title, ${deadline}, ${now}, ${now}, ${deadline}
      FROM album_email_subscription AS subscription
      JOIN album ON album.id = subscription.album_id
      CROSS JOIN LATERAL (
        SELECT subscription.id || ':' || ${kind}::text || ':' || (extract(epoch FROM ${deadline}) * 1000)::bigint AS key
      ) AS event
      WHERE subscription.confirmed_at IS NOT NULL AND album.status <> 'DRAFT'
        AND album.files_purge_started_at IS NULL
        AND (album.storage_expires_at IS NULL OR album.storage_expires_at > ${now})
        AND ${deadline} > ${now} AND ${deadline} <= ${within} ${open}
        AND NOT EXISTS (SELECT 1 FROM album_email_job AS job WHERE job.dedupe_key = event.key)
      ON CONFLICT (dedupe_key) DO NOTHING`;
  }

  private async deliver(origin: string, due: { id: string; nextAttemptAt: Date }, now: Date): Promise<void> {
    const lease = new Date(now.getTime() + 2 * MINUTE);
    const locked = await this.prisma.albumEmailJob.updateMany({
      where: { ...due, status: 'PENDING', expiresAt: { gt: now } },
      data: { nextAttemptAt: lease },
    });
    if (!locked.count) return;
    const job = await this.prisma.albumEmailJob.findUnique({ where: { id: due.id }, include: jobInclude });
    if (!job) return;
    const message = this.message(origin, job, now);
    const owned = { id: job.id, status: 'PENDING' as const, nextAttemptAt: lease };
    if (!message) {
      const reminder = job.kind === 'SELECTION_DEADLINE' || job.kind === 'STORAGE_DEADLINE';
      await this.prisma.albumEmailJob.updateMany({
        where: owned,
        data: reminder ? { nextAttemptAt: new Date(now.getTime() + 5 * MINUTE) } : { status: 'SKIPPED' },
      });
      return;
    }
    // Giữ khoảng thử lại ngắn hơn thời gian Resend nhớ khoá chống gửi trùng, kể cả khi app dừng giữa lượt gửi.
    const expiresAt = job.attempts === 0
      ? new Date(Math.min(job.expiresAt.getTime(), now.getTime() + RETRY_WINDOW))
      : job.expiresAt;
    const started = await this.prisma.albumEmailJob.updateMany({
      where: owned, data: { attempts: { increment: 1 }, expiresAt },
    });
    if (!started.count) return;
    const result = await this.transport.send(message, job.id);
    const retryAt = new Date(now.getTime() + Math.min(60, 2 ** Math.min(job.attempts + 1, 6)) * MINUTE);
    if (result === 'failed') this.logger.warn(`Dịch vụ email từ chối thư album ${job.id}.`);
    await this.prisma.albumEmailJob.updateMany({
      where: owned,
      data: result === 'retry' && retryAt < expiresAt
        ? { nextAttemptAt: retryAt }
        : { status: result === 'sent' ? 'SENT' : 'FAILED' },
    });
  }

  private message(origin: string, job: Job, now: Date): AlbumMail | null {
    const { subscription, referenceAt } = job;
    const { album } = subscription;
    if (album.status === 'DRAFT' || album.filesPurgeStartedAt ||
      (album.storageExpiresAt && album.storageExpiresAt <= now)) return null;
    const to = subscription.email;
    if (job.kind === 'VERIFY') {
      if (job.verifiedAt) return null;
      return {
        to,
        subject: 'Xác nhận nhận thông báo từ Tráp Ảnh',
        text: `Mở liên kết sau để xác nhận nhận thông báo cho album bạn vừa đăng ký. Liên kết có hiệu lực trong 30 phút.\n\n${this.subscriptions.link('confirm', job.id)}\n\nNếu bạn không đăng ký, hãy bỏ qua thư này.`,
      };
    }
    if (!subscription.confirmedAt) return null;
    const target = new URL(`/a/${album.publicToken}`, origin);
    const title = job.albumTitle ?? album.title;
    let subject: string;
    let detail: string;
    switch (job.kind) {
      case 'SELECTION_DEADLINE':
        if (referenceAt?.getTime() !== album.selectionDeadline?.getTime() || !referenceAt || closedReason(album, now)) return null;
        subject = 'Sắp hết hạn chọn ảnh';
        detail = `Hạn chọn ảnh là ${formatDeadline(referenceAt)}. Hãy mở album để chọn và chốt danh sách.`;
        break;
      case 'STORAGE_DEADLINE':
        if (referenceAt?.getTime() !== album.storageExpiresAt?.getTime() || !referenceAt) return null;
        subject = 'Sắp hết hạn mở album';
        detail = `Bạn có thể mở album đến ${formatDeadline(referenceAt)}. Hãy xem ảnh hoặc tải về nếu studio cho phép.`;
        break;
      case 'REOPENED':
        if (closedReason(album, now) || referenceAt?.getTime() !== album.submittedAt?.getTime()) return null;
        subject = 'Studio đã mở lại album';
        detail = 'Bạn có thể sửa lựa chọn. Hãy bấm chốt danh sách khi đã chọn xong.';
        break;
      case 'REPLY':
        if (!job.reply || !subscription.chooserId || job.reply.replyTo?.chooserId !== subscription.chooserId) return null;
        target.searchParams.set('photo', job.reply.photoId);
        target.searchParams.set('comment', job.replyId ?? '');
        subject = 'Studio đã trả lời góp ý của bạn';
        detail = 'Mở album để xem phản hồi trên ảnh.';
        break;
    }
    return {
      to,
      subject: `${subject} · ${title.replace(/[\r\n]+/g, ' ')}`,
      text: `${title}\n\n${detail}\n\n${target.toString()}\n\nHuỷ nhận thông báo cho album này\n${this.subscriptions.link('unsubscribe', subscription.id)}`,
    };
  }
}

function formatDeadline(date: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date) + ' (giờ Việt Nam)';
}

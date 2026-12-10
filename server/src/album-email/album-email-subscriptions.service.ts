import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { GoneException, Inject, Injectable, ServiceUnavailableException, HttpException, HttpStatus } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AlbumEmailTransport } from './album-email.transport.js';

const MINUTE = 60_000;
const VERIFY_TTL = 30 * MINUTE;

function invalidLink(): GoneException {
  return new GoneException('Liên kết email đã hết hạn hoặc không còn hiệu lực.');
}

@Injectable()
export class AlbumEmailSubscriptionsService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly transport: AlbumEmailTransport,
  ) {}

  async signup(albumId: string, chooserId: string, email: string, ip: string, now = new Date()): Promise<void> {
    if (!this.transport.origin) throw new ServiceUnavailableException('Album chưa hỗ trợ nhận thông báo qua email.');
    const ipHash = this.sign('ip', ip);
    const since = new Date(now.getTime() - 60 * MINUTE);
    await this.prisma.$transaction(async (tx) => {
      // Tuần tự hoá yêu cầu cùng IP hoặc email để giới hạn gửi vẫn đúng khi có nhiều máy chủ.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`album-email:ip:${ipHash}`}, 0))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`album-email:address:${email}`}, 0))`;
      const ipCount = await tx.albumEmailJob.count({ where: { requestIpHash: ipHash, createdAt: { gte: since } } });
      if (ipCount >= 12) throw new HttpException('Đã gửi nhiều yêu cầu. Vui lòng thử lại sau.', HttpStatus.TOO_MANY_REQUESTS);
      const current = await tx.albumEmailSubscription.findUnique({ where: { albumId_email: { albumId, email } } });
      if (current?.confirmedAt && current.chooserId === chooserId) return;
      const recent = await tx.albumEmailJob.findMany({
        where: { kind: 'VERIFY', subscription: { email }, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 3,
        select: { subscriptionId: true, createdAt: true },
      });
      if (recent.length >= 3 || recent.some((job) => job.subscriptionId === current?.id &&
        job.createdAt.getTime() > now.getTime() - 5 * MINUTE)) return;

      const subscription = current ?? await tx.albumEmailSubscription.create({ data: { albumId, email } });
      await tx.albumEmailJob.create({
        data: {
          kind: 'VERIFY',
          subscriptionId: subscription.id,
          verifyChooserId: chooserId,
          requestIpHash: ipHash,
          dedupeKey: randomUUID(),
          createdAt: now,
          nextAttemptAt: now,
          expiresAt: new Date(now.getTime() + VERIFY_TTL),
        },
      });
    });
  }

  async confirm(token: string, now = new Date()): Promise<{ albumPath: string }> {
    const id = this.verify('confirm', token);
    return this.prisma.$transaction(async (tx) => {
      const job = await tx.albumEmailJob.findUnique({
        where: { id },
        include: { subscription: { include: { album: true } } },
      });
      if (job?.kind !== 'VERIFY' || job.expiresAt <= now || !job.verifyChooserId) throw invalidLink();
      const { album } = job.subscription;
      if (album.status === 'DRAFT' || album.filesPurgeStartedAt ||
        (album.storageExpiresAt && album.storageExpiresAt <= now)) throw invalidLink();
      const chooser = await tx.chooser.findFirst({ where: { id: job.verifyChooserId, albumId: album.id }, select: { id: true } });
      if (!chooser) throw invalidLink();

      const used = await tx.albumEmailJob.updateMany({ where: { id, verifiedAt: null }, data: { verifiedAt: now } });
      if (used.count) {
        await tx.albumEmailSubscription.update({
          where: { id: job.subscriptionId }, data: { confirmedAt: now, chooserId: chooser.id },
        });
      }
      return { albumPath: `/a/${album.publicToken}` };
    });
  }

  async unsubscribe(token: string): Promise<void> {
    const id = this.verify('unsubscribe', token);
    await this.prisma.albumEmailSubscription.deleteMany({ where: { id } });
  }

  link(action: 'confirm' | 'unsubscribe', id: string): string {
    return `${this.transport.origin}/thong-bao-email#${action}=${id}.${this.sign(action, id)}`;
  }

  authorizeCron(header?: string): boolean {
    const secret = this.env.ALBUM_EMAIL_CRON_SECRET;
    if (!secret || !header?.startsWith('Bearer ')) return false;
    return timingSafeEqual(Buffer.from(this.sign('cron', header.slice(7))), Buffer.from(this.sign('cron', secret)));
  }

  private verify(action: 'confirm' | 'unsubscribe', token: string): string {
    const [id, signature] = token.split('.');
    if (!id || signature?.length !== 43) throw invalidLink();
    if (!timingSafeEqual(Buffer.from(this.sign(action, id)), Buffer.from(signature))) throw invalidLink();
    return id;
  }

  private sign(purpose: string, value: string): string {
    return createHmac('sha256', this.env.JWT_SECRET).update(`album-email:${purpose}:${value}`).digest('base64url');
  }
}

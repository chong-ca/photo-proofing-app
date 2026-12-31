import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { STORAGE_NOTICE_MS, STORAGE_RETENTION_MS } from '@trap-anh/shared';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { albumPrefix } from './storage-keys.js';
import { StorageOrphanService } from './storage-orphan.service.js';
import { StorageService } from './storage.service.js';

const HOUR_MS = 60 * 60 * 1000;
const BATCH_SIZE = 50;

@Injectable()
export class StoragePurgeService implements OnModuleDestroy {
  private readonly logger = new Logger(StoragePurgeService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly orphans: StorageOrphanService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  start(): void {
    if (this.timer) return;
    if (!this.env.STORAGE_CLEANUP_ENABLED) {
      this.logger.warn('Job dọn kho ảnh đang tắt (STORAGE_CLEANUP_ENABLED=false)');
      return;
    }
    const tick = () => {
      void this.run().catch((err: unknown) => {
        this.logger.error(`Lượt dọn kho ảnh bị lỗi: ${String(err)}`);
      });
      void this.orphans.run().catch((err: unknown) => {
        this.logger.error(`Lượt dọn file mồ côi bị lỗi: ${String(err)}`);
      });
    };
    this.timer = setInterval(tick, HOUR_MS).unref();
    tick();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async run(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const cutoff = new Date(now.getTime() - STORAGE_RETENTION_MS);
      const noticeCutoff = new Date(cutoff.getTime() + STORAGE_NOTICE_MS);
      const noticeGivenBy = new Date(now.getTime() - STORAGE_NOTICE_MS);
      await this.prisma.$executeRaw`
        UPDATE album SET files_purge_notice_at = ${now}
        WHERE files_purge_notice_at IS NULL
          AND files_purge_started_at IS NULL
          AND storage_expires_at <= ${noticeCutoff}
          AND updated_at <= ${noticeCutoff}`;
      // Điều kiện và lệnh ghi dùng chung một UPDATE. Giữ nguyên updated_at của studio.
      await this.prisma.$executeRaw`
        UPDATE album SET files_purge_started_at = ${now}
        WHERE files_purge_started_at IS NULL
          AND files_purge_notice_at <= ${noticeGivenBy}
          AND storage_expires_at <= ${cutoff}
          AND updated_at <= ${cutoff}`;

      // Chờ URL PUT đã cấp hết hạn rồi mới dọn file.
      const readyAt = new Date(now.getTime() - HOUR_MS);
      let cursor: string | undefined;
      let completed = 0;
      for (;;) {
        const albums = await this.prisma.album.findMany({
          where: {
            filesPurgeStartedAt: { lte: readyAt },
            filesPurgedAt: null,
            ...(cursor ? { id: { gt: cursor } } : {}),
          },
          select: { id: true },
          orderBy: { id: 'asc' },
          take: BATCH_SIZE,
        });
        if (albums.length === 0) return;

        for (const { id } of albums) {
          cursor = id;
          try {
            await this.storage.deletePrefix(albumPrefix(id));
            await this.prisma.$executeRaw`
              UPDATE album SET files_purged_at = ${now}
              WHERE id = ${id}::uuid AND files_purged_at IS NULL`;
            completed += 1;
            if (completed === BATCH_SIZE) return;
          } catch (err) {
            this.logger.warn(`Không dọn hết file của album ${id}: ${String(err)}`);
          }
        }
      }
    } finally {
      this.running = false;
    }
  }
}

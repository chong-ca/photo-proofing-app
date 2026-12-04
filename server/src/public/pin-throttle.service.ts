import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export const PIN_MAX_FAILURES = 5;
export const PIN_WINDOW_MS = 15 * 60 * 1000;
export const PIN_LOCK_MS = 15 * 60 * 1000;

// Khoá theo (album, IP) chứ không khoá cả album: người có link không thể cố ý nhập sai
// để chặn cả nhà vào xem.
@Injectable()
export class PinThrottleService {
  constructor(private readonly prisma: PrismaService) {}

  /** Số giây còn bị khoá; 0 = được thử. */
  async lockedForSeconds(albumId: string, ip: string, now: Date): Promise<number> {
    const row = await this.prisma.pinAttempt.findUnique({ where: { albumId_ip: { albumId, ip } } });
    if (!row?.lockedUntil || row.lockedUntil <= now) return 0;
    return Math.ceil((row.lockedUntil.getTime() - now.getTime()) / 1000);
  }

  /** Ghi một lần sai. Trả số giây bị khoá nếu lần này chạm ngưỡng, ngược lại 0. */
  async recordFailure(albumId: string, ip: string, now: Date): Promise<number> {
    const windowFloor = new Date(now.getTime() - PIN_WINDOW_MS);
    // Một câu UPSERT để hai request sai đồng thời không cùng đọc một giá trị cũ rồi ghi đè nhau.
    const [row] = await this.prisma.$queryRaw<{ failed_count: number }[]>`
      INSERT INTO pin_attempt (album_id, ip, failed_count, window_start)
      VALUES (${albumId}::uuid, ${ip}, 1, ${now})
      ON CONFLICT (album_id, ip) DO UPDATE SET
        failed_count = CASE WHEN pin_attempt.window_start < ${windowFloor}
                            THEN 1 ELSE pin_attempt.failed_count + 1 END,
        window_start = CASE WHEN pin_attempt.window_start < ${windowFloor}
                            THEN ${now} ELSE pin_attempt.window_start END
      RETURNING failed_count`;
    if (!row || row.failed_count < PIN_MAX_FAILURES) return 0;

    await this.prisma.pinAttempt.update({
      where: { albumId_ip: { albumId, ip } },
      data: { lockedUntil: new Date(now.getTime() + PIN_LOCK_MS), failedCount: 0, windowStart: now },
    });
    return PIN_LOCK_MS / 1000;
  }

  async reset(albumId: string, ip: string): Promise<void> {
    await this.prisma.pinAttempt.deleteMany({ where: { albumId, ip } });
  }
}

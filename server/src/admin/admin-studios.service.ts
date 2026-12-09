import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { z } from 'zod';
import { startOfVnMonth, type AdminOverview, type AdminStudio, type updateAdminStudioRequestSchema } from '@trap-anh/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';

type UpdateInput = z.output<typeof updateAdminStudioRequestSchema>;

const NEW_STUDIO_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

interface StudioStats {
  studioId: string;
  albumCount: number;
  albumsThisMonth: number;
  photoCount: number;
  storageBytes: number;
}

const EMPTY_STATS = { albumCount: 0, albumsThisMonth: 0, photoCount: 0, storageBytes: 0 };

@Injectable()
export class AdminStudiosService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(now: Date): Promise<AdminOverview> {
    const [studioCount, suspendedStudioCount, newStudioCount, albumCount, photoCount, photos] = await Promise.all([
      this.prisma.studio.count(),
      this.prisma.studio.count({ where: { suspendedAt: { not: null } } }),
      this.prisma.studio.count({ where: { createdAt: { gte: new Date(now.getTime() - NEW_STUDIO_WINDOW_MS) } } }),
      this.prisma.album.count(),
      this.prisma.photo.count(),
      this.prisma.photo.aggregate({ where: { album: { filesPurgedAt: null } }, _sum: { sizeBytes: true } }),
    ]);
    return {
      studioCount,
      suspendedStudioCount,
      newStudioCount,
      albumCount,
      photoCount,
      storageBytes: Number(photos._sum.sizeBytes ?? 0n),
    };
  }

  list(now: Date): Promise<AdminStudio[]> {
    return this.load(now);
  }

  async update(id: string, input: UpdateInput, now: Date): Promise<AdminStudio> {
    const current = await this.prisma.studio.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Không tìm thấy studio');

    const data: Prisma.StudioUncheckedUpdateInput = {};
    if (input.planId !== undefined) {
      if (input.planId !== null && !(await this.prisma.plan.findUnique({ where: { id: input.planId } }))) {
        throw new UnprocessableEntityException('Gói không tồn tại');
      }
      data.planId = input.planId;
    }
    if (input.planExpiresAt !== undefined) {
      data.planExpiresAt = input.planExpiresAt === null ? null : new Date(input.planExpiresAt);
    }
    // Hạn chỉ có nghĩa khi studio có gói: gỡ gói thì gỡ luôn hạn.
    const planId = input.planId === undefined ? current.planId : input.planId;
    if (planId === null && (input.planId !== undefined || input.planExpiresAt !== undefined)) data.planExpiresAt = null;
    // Khoá lại studio đang khoá giữ nguyên mốc cũ: gọi lặp không đổi kết quả.
    if (input.suspended !== undefined) data.suspendedAt = input.suspended ? (current.suspendedAt ?? now) : null;

    await this.prisma.studio.update({ where: { id }, data });
    const [studio] = await this.load(now, id);
    if (!studio) throw new NotFoundException('Không tìm thấy studio');
    return studio;
  }

  private async load(now: Date, id?: string): Promise<AdminStudio[]> {
    const monthStart = startOfVnMonth(now);
    const [studios, stats] = await Promise.all([
      this.prisma.studio.findMany({
        ...(id ? { where: { id } } : {}),
        orderBy: { createdAt: 'desc' },
        include: {
          plan: { select: { id: true, name: true } },
          users: { where: { role: 'OWNER' }, orderBy: { createdAt: 'asc' }, take: 1, select: { email: true } },
        },
      }),
      // Một câu GROUP BY thay cho đếm từng studio: danh sách không phải chạy N câu truy vấn.
      this.prisma.$queryRaw<StudioStats[]>`
        SELECT a.studio_id AS "studioId",
               COUNT(DISTINCT a.id)::int AS "albumCount",
               (COUNT(DISTINCT a.id) FILTER (WHERE a.created_at >= ${monthStart}))::int AS "albumsThisMonth",
               COUNT(p.id)::int AS "photoCount",
               COALESCE(SUM(p.size_bytes) FILTER (WHERE a.files_purged_at IS NULL), 0)::float8 AS "storageBytes"
        FROM album a
        LEFT JOIN photo p ON p.album_id = a.id
        ${id ? Prisma.sql`WHERE a.studio_id = ${id}::uuid` : Prisma.empty}
        GROUP BY a.studio_id`,
    ]);
    const statsByStudio = new Map(stats.map((s) => [s.studioId, s]));
    return studios.map((s) => {
      const stat = statsByStudio.get(s.id) ?? EMPTY_STATS;
      return {
        id: s.id,
        name: s.name,
        slug: s.slug,
        ownerEmail: s.users[0]?.email ?? null,
        plan: s.plan,
        planExpiresAt: s.planExpiresAt?.toISOString() ?? null,
        suspendedAt: s.suspendedAt?.toISOString() ?? null,
        albumCount: stat.albumCount,
        albumsThisMonth: stat.albumsThisMonth,
        photoCount: stat.photoCount,
        storageBytes: stat.storageBytes,
        createdAt: s.createdAt.toISOString(),
      };
    });
  }
}

import { Injectable } from '@nestjs/common';
import type { StudioSettings, TagPresets } from '@proofing/shared';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class StudioService {
  constructor(private readonly prisma: PrismaService) {}

  async settings(studioId: string): Promise<StudioSettings> {
    const studio = await this.prisma.studio.findUniqueOrThrow({ where: { id: studioId } });
    return { name: studio.name, phone: studio.phone };
  }

  async update(studioId: string, input: { name?: string | undefined; phone?: string | null | undefined }): Promise<StudioSettings> {
    const studio = await this.prisma.studio.update({
      where: { id: studioId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      },
    });
    return { name: studio.name, phone: studio.phone };
  }

  async tagPresets(studioId: string): Promise<TagPresets> {
    const rows = await this.prisma.tagPreset.findMany({ where: { studioId }, orderBy: { sortOrder: 'asc' } });
    return { labels: rows.map((r) => r.label) };
  }

  /** Thay cả danh sách một lần: giao diện sửa/sắp xếp/xoá tag rồi lưu, đơn giản hơn API từng tag. */
  async replaceTagPresets(studioId: string, labels: string[]): Promise<TagPresets> {
    await this.prisma.$transaction([
      this.prisma.tagPreset.deleteMany({ where: { studioId } }),
      this.prisma.tagPreset.createMany({ data: labels.map((label, sortOrder) => ({ studioId, label, sortOrder })) }),
    ]);
    return this.tagPresets(studioId);
  }
}

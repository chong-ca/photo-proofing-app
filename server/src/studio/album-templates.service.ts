import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ALBUM_PACKAGE_PALETTE } from '@trap-anh/shared';
import type { AlbumTemplate, AlbumTemplateInput } from '@trap-anh/shared';
import { isRecordNotFound, isUniqueViolation } from '../common/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AlbumTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(studioId: string): Promise<AlbumTemplate[]> {
    return this.prisma.albumTemplate.findMany({ where: { studioId }, orderBy: { name: 'asc' } });
  }

  async create(studioId: string, input: AlbumTemplateInput): Promise<AlbumTemplate> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM studio WHERE id = ${studioId}::uuid FOR UPDATE`;
        const usage = await tx.albumTemplate.groupBy({ by: ['color'], where: { studioId }, _count: { _all: true } });
        const counts = new Map(usage.map((item) => [item.color, item._count._all]));
        // Ưu tiên màu ít dùng nhất, theo thứ tự bảng màu khi bằng nhau.
        const { color } = ALBUM_PACKAGE_PALETTE.reduce((selected, option) =>
          (counts.get(option.color) ?? 0) < (counts.get(selected.color) ?? 0) ? option : selected);
        return tx.albumTemplate.create({
          data: {
            studioId,
            ...input,
            color,
            gatePhotoCount: input.gatePhotoCount ?? 0,
            tablePhotoCount: input.tablePhotoCount ?? 0,
          },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Tên mẫu album đã tồn tại');
      throw error;
    }
  }

  async update(studioId: string, id: string, input: AlbumTemplateInput): Promise<AlbumTemplate> {
    const { gatePhotoCount, tablePhotoCount, ...fields } = input;
    try {
      return await this.prisma.albumTemplate.update({
        where: { id, studioId },
        data: {
          ...fields,
          ...(gatePhotoCount === undefined ? {} : { gatePhotoCount }),
          ...(tablePhotoCount === undefined ? {} : { tablePhotoCount }),
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Tên mẫu album đã tồn tại');
      if (isRecordNotFound(error)) throw new NotFoundException('Không tìm thấy mẫu album');
      throw error;
    }
  }

  async remove(studioId: string, id: string): Promise<void> {
    const { count } = await this.prisma.albumTemplate.deleteMany({ where: { id, studioId } });
    if (count === 0) throw new NotFoundException('Không tìm thấy mẫu album');
  }
}

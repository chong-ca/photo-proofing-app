import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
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
      return await this.prisma.albumTemplate.create({ data: { studioId, ...input } });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Tên mẫu album đã tồn tại');
      throw error;
    }
  }

  async update(studioId: string, id: string, input: AlbumTemplateInput): Promise<AlbumTemplate> {
    try {
      return await this.prisma.albumTemplate.update({ where: { id, studioId }, data: input });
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

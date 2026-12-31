import { Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { z } from 'zod';
import {
  LOGO_MAX_BYTES,
  type presignLogoRequestSchema,
  type PresignLogoResponse,
  type StudioSettings,
  type TagPresets,
  type updateStudioRequestSchema,
} from '@trap-anh/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { studioLogoPrefix, toStudioProfile } from './studio-profile.js';

type UpdateInput = z.output<typeof updateStudioRequestSchema>;
type PresignLogoInput = z.output<typeof presignLogoRequestSchema>;

const EXT_BY_TYPE: Record<PresignLogoInput['contentType'], string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};
const LOGO_FORMATS = new Set(['jpeg', 'png', 'webp']);

@Injectable()
export class StudioService {
  private readonly logger = new Logger(StudioService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async settings(studioId: string): Promise<StudioSettings> {
    const studio = await this.prisma.studio.findUniqueOrThrow({ where: { id: studioId } });
    return toStudioProfile(this.storage, studio);
  }

  async update(studioId: string, input: UpdateInput): Promise<StudioSettings> {
    const data: Prisma.StudioUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.phone !== undefined) data.phone = input.phone;
    if (input.address !== undefined) data.address = input.address;
    if (input.website !== undefined) data.website = input.website;
    if (input.email !== undefined) data.contactEmail = input.email;
    if (input.primaryColor !== undefined) data.primaryColor = input.primaryColor;
    const studio = await this.prisma.studio.update({ where: { id: studioId }, data });
    return toStudioProfile(this.storage, studio);
  }

  /** Trình duyệt PUT logo thẳng lên S3 như ảnh album, rồi gọi setLogo để gắn vào studio. */
  async presignLogo(studioId: string, input: PresignLogoInput): Promise<PresignLogoResponse> {
    const key = `${studioLogoPrefix(studioId)}${randomUUID()}${EXT_BY_TYPE[input.contentType]}`;
    return { key, url: await this.storage.presignPut(key, input.contentType, input.sizeBytes) };
  }

  async setLogo(studioId: string, key: string): Promise<StudioSettings> {
    // Chỉ nhận key do presignLogo cấp cho đúng studio này: không cho trỏ logo sang file của studio khác.
    if (!key.startsWith(studioLogoPrefix(studioId)) || key.includes('..')) {
      throw new UnprocessableEntityException('Logo không hợp lệ');
    }
    const current = await this.prisma.studio.findUniqueOrThrow({ where: { id: studioId } });
    // Client gửi lại cùng key (retry) thì trả kết quả cũ.
    if (current.logoKey === key) return toStudioProfile(this.storage, current);

    const size = await this.storage.headSize(key);
    if (size === null) throw new UnprocessableEntityException('Chưa upload logo');
    if (size > LOGO_MAX_BYTES) {
      await this.discard(key);
      throw new UnprocessableEntityException('Logo tối đa 2MB');
    }
    const format = await sharp(await this.storage.getBytes(key), { failOn: 'error' })
      .metadata()
      .then((m) => m.format)
      .catch(() => undefined);
    if (!format || !LOGO_FORMATS.has(format)) {
      await this.discard(key);
      throw new UnprocessableEntityException('Logo phải là ảnh JPEG, PNG hoặc WebP hợp lệ');
    }

    const studio = await this.prisma.studio.update({ where: { id: studioId }, data: { logoKey: key } });
    if (current.logoKey) await this.discard(current.logoKey);
    return toStudioProfile(this.storage, studio);
  }

  async removeLogo(studioId: string): Promise<StudioSettings> {
    const current = await this.prisma.studio.findUniqueOrThrow({ where: { id: studioId } });
    const studio = await this.prisma.studio.update({ where: { id: studioId }, data: { logoKey: null } });
    if (current.logoKey) await this.discard(current.logoKey);
    return toStudioProfile(this.storage, studio);
  }

  async tagPresets(studioId: string): Promise<TagPresets> {
    const rows = await this.prisma.tagPreset.findMany({ where: { studioId }, orderBy: { sortOrder: 'asc' } });
    return { labels: rows.map((r) => r.label) };
  }

  /** Ghi cả danh sách theo thứ tự trong một giao dịch. */
  async replaceTagPresets(studioId: string, labels: string[]): Promise<TagPresets> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM studio WHERE id = ${studioId}::uuid FOR UPDATE`;
      await tx.tagPreset.deleteMany({ where: { studioId } });
      await tx.tagPreset.createMany({ data: labels.map((label, sortOrder) => ({ studioId, label, sortOrder })) });
    });
    return { labels };
  }

  // DB đã không còn trỏ tới file: xoá hỏng thì chỉ để lại file mồ côi trên S3, không báo lỗi cho studio.
  private async discard(key: string): Promise<void> {
    try {
      await this.storage.deleteKeys([key]);
    } catch (err) {
      this.logger.warn(`Không xoá được logo ${key}: ${String(err)}`);
    }
  }
}

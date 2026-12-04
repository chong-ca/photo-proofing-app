import { Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import sharp from 'sharp';
import exifr from 'exifr';
import { MAX_UPLOAD_BYTES } from '@proofing/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { THUMB_WIDTHS, thumbKey } from '../storage/storage-keys.js';
import type { Photo as PhotoRow } from '../generated/prisma/client.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { parseExifDateTime } from './exif-time.js';

const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp']);

export interface IngestInput {
  albumId: string;
  folderId: string;
  fileName: string;
  /** Key của file đã nằm trên S3. */
  key: string;
  kind?: 'ORIGINAL' | 'EDITED';
  /** Bản chỉnh sửa trỏ về ảnh gốc của nó. */
  pairedPhotoId?: string;
}

export type IngestResult =
  | { kind: 'created' | 'existing'; photo: PhotoRow }
  | { kind: 'missing' }
  | { kind: 'duplicate-name' };

@Injectable()
export class PhotoIngestService {
  private readonly logger = new Logger(PhotoIngestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async ingest(input: IngestInput): Promise<IngestResult> {
    // Finalize gọi lại cùng key (client retry) thì trả ảnh đã có, không làm lại.
    const existing = await this.prisma.photo.findUnique({ where: { storageKey: input.key } });
    if (existing) return { kind: 'existing', photo: existing };

    const size = await this.storage.headSize(input.key);
    if (size === null) return { kind: 'missing' };
    if (size > MAX_UPLOAD_BYTES) {
      await this.discard(input.key);
      throw new UnprocessableEntityException('Ảnh vượt quá 50MB');
    }

    const bytes = await this.storage.getBytes(input.key);
    const analysed = await analyse(bytes).catch(() => null);
    if (!analysed) {
      await this.discard(input.key);
      throw new UnprocessableEntityException('File không phải ảnh JPEG, PNG hoặc WebP hợp lệ');
    }

    let photo: PhotoRow;
    try {
      photo = await this.prisma.photo.create({
        data: {
          albumId: input.albumId,
          folderId: input.folderId,
          fileName: input.fileName,
          storageKey: input.key,
          width: analysed.width,
          height: analysed.height,
          takenAt: analysed.takenAt,
          sizeBytes: BigInt(size),
          kind: input.kind ?? 'ORIGINAL',
          pairedPhotoId: input.pairedPhotoId ?? null,
        },
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      // Hai request finalize cùng key chạy song song: request kia đã tạo xong, dùng lại.
      const raced = await this.prisma.photo.findUnique({ where: { storageKey: input.key } });
      if (raced) return { kind: 'existing', photo: raced };
      await this.discard(input.key);
      return { kind: 'duplicate-name' };
    }

    try {
      for (const width of THUMB_WIDTHS) {
        const thumb = await sharp(bytes)
          .rotate()
          .resize({ width, withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();
        await this.storage.put(thumbKey(input.albumId, photo.id, width), thumb, 'image/webp');
      }
    } catch (err) {
      // Không để lại ảnh trong DB mà không có thumbnail: khách sẽ thấy ô ảnh vỡ.
      await this.prisma.photo.delete({ where: { id: photo.id } });
      throw err;
    }

    return { kind: 'created', photo };
  }

  private async discard(key: string): Promise<void> {
    try {
      await this.storage.deleteKeys([key]);
    } catch (err) {
      this.logger.warn(`Không xoá được file upload hỏng ${key}: ${String(err)}`);
    }
  }
}

async function analyse(bytes: Buffer): Promise<{ width: number; height: number; takenAt: Date | null }> {
  const meta = await sharp(bytes, { failOn: 'error' }).metadata();
  if (!meta.format || !ACCEPTED_FORMATS.has(meta.format)) throw new Error('unsupported format');
  // Đọc thử toàn bộ điểm ảnh: header hợp lệ nhưng thân file hỏng thì metadata() vẫn qua.
  await sharp(bytes, { failOn: 'error' }).stats();

  // EXIF orientation 5-8 là ảnh xoay 90°: kích thước hiển thị đảo chiều so với kích thước lưu.
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = rotated ? meta.height : meta.width;
  const height = rotated ? meta.width : meta.height;

  const exif = (await exifr
    .parse(bytes, { pick: ['DateTimeOriginal', 'OffsetTimeOriginal'], reviveValues: false })
    .catch(() => null)) as { DateTimeOriginal?: unknown; OffsetTimeOriginal?: unknown } | null;

  return {
    width,
    height,
    takenAt: parseExifDateTime(exif?.DateTimeOriginal, exif?.OffsetTimeOriginal),
  };
}

import { ConflictException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import sharp from 'sharp';
import exifr from 'exifr';
import { EDITED_MATCH_REQUIRED, MAX_UPLOAD_BYTES } from '@trap-anh/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { MOBILE_PREVIEW_WIDTH, THUMB_WIDTHS, thumbKey } from '../storage/storage-keys.js';
import type { Photo as PhotoRow } from '../generated/prisma/client.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { parseExifDateTime } from './exif-time.js';
import { heicPreview } from './heic-preview.js';

const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const LARGEST_THUMB_WIDTH = Math.max(...THUMB_WIDTHS);
// Số ảnh được xử lý cùng lúc trong một tiến trình API. Mỗi ảnh giữ file gốc (tới 50MB) trong RAM và
// chiếm một luồng của libuv threadpool (mặc định 4 luồng, dùng chung với băm mật khẩu và DNS):
// để 3 thì studio upload cả nghìn ảnh cũng không làm đầy RAM hay làm nghẽn đăng nhập của người khác.
export const INGEST_CONCURRENCY = 3;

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
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async ingest(input: IngestInput): Promise<IngestResult> {
    // Finalize gọi lại cùng key (client retry) thì trả ảnh đã có, không làm lại.
    const existing = await this.prisma.photo.findUnique({ where: { storageKey: input.key } });
    if (existing) return { kind: 'existing', photo: existing };
    return this.withSlot(() => this.process(input));
  }

  private async process(input: IngestInput): Promise<IngestResult> {
    const size = await this.storage.headSize(input.key);
    if (size === null) return { kind: 'missing' };
    if (size > MAX_UPLOAD_BYTES) {
      await this.discard([input.key]);
      throw new UnprocessableEntityException('Ảnh vượt quá 50MB');
    }

    const bytes = await this.storage.getBytes(input.key);
    const analysed = await analyse(bytes).catch(() => null);
    if (!analysed) {
      await this.discard([input.key]);
      throw new UnprocessableEntityException('File không phải ảnh JPEG, PNG, WebP hoặc HEIC/HEIF hợp lệ');
    }

    try {
      const saved = await this.prisma.$transaction(async (tx) => {
        // Giữ khoá chia sẻ đến khi ghi thumbnail xong để job không đánh dấu giữa lúc finalize.
        const [album] = await tx.$queryRaw<{ files_purge_started_at: Date | null }[]>`
          SELECT files_purge_started_at FROM album WHERE id = ${input.albumId}::uuid FOR SHARE`;
        if (!album) throw new NotFoundException('Không tìm thấy album');
        if (album.files_purge_started_at) {
          throw new ConflictException('Album đã bắt đầu dọn ảnh, không thể hoàn tất upload');
        }

        const signal = AbortSignal.timeout(45_000);
        // Job mồ côi có thể xoá file sau bước đọc ban đầu, lúc giải mã ảnh chưa giữ khoá album.
        if (await this.storage.headSize(input.key, signal) === null) return null;

        if (input.pairedPhotoId) {
          // Kiểm tra lại ảnh gốc sau khi khoá album và xử lý lần lượt các lượt thay cùng một bản sửa.
          const [original] = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM photo
            WHERE id = ${input.pairedPhotoId}::uuid AND album_id = ${input.albumId}::uuid AND kind = 'ORIGINAL'
            FOR NO KEY UPDATE`;
          if (!original) return { kind: 'missing-original' as const };
        }

        // Thay bản chỉnh sửa trong cùng transaction. Giữ bản cũ nếu file mới bị xoá hoặc xử lý lỗi.
        const previous = input.pairedPhotoId
          ? await tx.photo.findUnique({ where: { pairedPhotoId: input.pairedPhotoId } })
          : null;
        if (previous?.storageKey === input.key) return { kind: 'existing' as const, photo: previous, replaced: null };
        if (previous) await tx.photo.deleteMany({ where: { id: previous.id } });

        const created = await tx.photo.create({
          data: {
            albumId: input.albumId,
            folderId: input.folderId,
            fileName: input.fileName,
            storageKey: input.key,
            width: analysed.width,
            height: analysed.height,
            hasMobilePreview: analysed.width > MOBILE_PREVIEW_WIDTH,
            takenAt: analysed.takenAt,
            sizeBytes: BigInt(size),
            kind: input.kind ?? 'ORIGINAL',
            pairedPhotoId: input.pairedPhotoId ?? null,
          },
        });
        for (const width of THUMB_WIDTHS) {
          if (width === MOBILE_PREVIEW_WIDTH && !created.hasMobilePreview) continue;
          const thumb = await sharp(analysed.preview.data, { raw: analysed.preview.raw })
            .resize({ width, withoutEnlargement: true })
            .webp({ quality: 80 })
            .toBuffer();
          await this.storage.put(thumbKey(input.albumId, created.id, width), thumb, 'image/webp', signal);
        }
        return { kind: 'created' as const, photo: created, replaced: previous };
      }, { timeout: 60_000 });
      if (!saved) return { kind: 'missing' };
      if (saved.kind === 'missing-original') {
        await this.discard([input.key]);
        throw new NotFoundException({ message: 'Không tìm thấy ảnh gốc trong album', reason: EDITED_MATCH_REQUIRED });
      }
      if (saved.replaced) {
        const { id, storageKey } = saved.replaced;
        await this.discard([storageKey, ...THUMB_WIDTHS.map((width) => thumbKey(input.albumId, id, width))]);
      }
      return { kind: saved.kind, photo: saved.photo };
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      // Hai request finalize cùng key chạy song song: request kia đã tạo xong, dùng lại.
      const raced = await this.prisma.photo.findUnique({ where: { storageKey: input.key } });
      if (raced) return { kind: 'existing', photo: raced };
      await this.discard([input.key]);
      return { kind: 'duplicate-name' };
    }
  }

  /** Chạy `work` khi còn chỗ; hết chỗ thì xếp hàng theo thứ tự đến. */
  private async withSlot<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= INGEST_CONCURRENCY) {
      // Người đi trước trao thẳng chỗ của mình khi xong, nên ở nhánh này không tăng `running`.
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.running += 1;
    }
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running -= 1;
    }
  }

  private async discard(keys: string[]): Promise<void> {
    try {
      await this.storage.deleteKeys(keys);
    } catch (err) {
      this.logger.warn(`Không xoá được các file ${keys.join(', ')}: ${String(err)}`);
    }
  }
}

interface Analysed {
  width: number;
  height: number;
  takenAt: Date | null;
  /** Điểm ảnh đã xoay đúng chiều, sRGB 8-bit, rộng tối đa bằng thumbnail lớn nhất. */
  preview: { data: Buffer; raw: { width: number; height: number; channels: 1 | 2 | 3 | 4 } };
}

async function analyse(bytes: Buffer): Promise<Analysed> {
  const meta = await sharp(bytes, { failOn: 'error' }).metadata();
  if (meta.format === 'heif' && meta.compression === 'hevc') {
    const preview = await heicPreview(bytes, LARGEST_THUMB_WIDTH);
    return { ...preview, takenAt: await readTakenAt(bytes) };
  }
  if (!meta.format || !ACCEPTED_FORMATS.has(meta.format)) throw new Error('unsupported format');
  // Giải mã file gốc đúng một lần. Lần giải mã này vừa là bước kiểm tra thân file (header hợp lệ nhưng
  // thân hỏng thì metadata() vẫn qua), vừa là nguồn cho mọi thumbnail: giải mã ảnh 20MP là phần tốn CPU nhất
  // của một lần upload, không lặp lại cho từng cỡ thumbnail.
  const { data, info } = await sharp(bytes, { failOn: 'error' })
    .rotate()
    .resize({ width: LARGEST_THUMB_WIDTH, withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });

  // EXIF orientation 5-8 là ảnh xoay 90°: kích thước hiển thị đảo chiều so với kích thước lưu.
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = rotated ? meta.height : meta.width;
  const height = rotated ? meta.width : meta.height;

  return {
    width,
    height,
    takenAt: await readTakenAt(bytes),
    preview: { data, raw: { width: info.width, height: info.height, channels: info.channels } },
  };
}

async function readTakenAt(bytes: Buffer): Promise<Date | null> {
  const exif = (await exifr
    .parse(bytes, { pick: ['DateTimeOriginal', 'OffsetTimeOriginal'], reviveValues: false })
    .catch(() => null)) as { DateTimeOriginal?: unknown; OffsetTimeOriginal?: unknown } | null;
  return parseExifDateTime(exif?.DateTimeOriginal, exif?.OffsetTimeOriginal);
}

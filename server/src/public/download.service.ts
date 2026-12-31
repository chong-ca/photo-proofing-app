import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { once } from 'node:events';
import type { Readable, Writable } from 'node:stream';
import archiver from 'archiver';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { isDisplayKey, thumbKey } from '../storage/storage-keys.js';
import { slugify } from '../auth/slug.js';
import type { PublicContext } from './public-access.service.js';

export interface PhotoFile {
  key: string;
  fileName: string;
  contentType: string;
}

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
};

export interface ZipPlan {
  fileName: string;
  entries: { key: string; name: string }[];
}

@Injectable()
export class DownloadService {
  private readonly logger = new Logger(DownloadService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Kiểm tra quyền và lập danh sách file trước khi gửi header, để lỗi vẫn trả được mã HTTP đúng. */
  async plan(ctx: PublicContext, scope: 'all' | 'picked', size: 'web' | 'original' | 'edited'): Promise<ZipPlan> {
    const { album } = ctx;
    if (!album.allowDownload) throw new ForbiddenException('Studio chưa cho phép tải ảnh của album này');
    if (size === 'edited' && album.status !== 'DELIVERED') {
      throw new ConflictException('Studio chưa giao ảnh chỉnh sửa');
    }

    const originals = await this.prisma.photo.findMany({
      where: {
        albumId: album.id,
        kind: 'ORIGINAL',
        ...(scope === 'picked' ? { picks: { some: {} } } : {}),
        ...(size === 'edited' ? { pairedBy: { isNot: null } } : {}),
      },
      include: { folder: { select: { name: true, sortOrder: true } }, pairedBy: true },
      orderBy: [{ folder: { sortOrder: 'asc' } }, { fileName: 'asc' }],
    });
    // Tải bản sửa: mỗi ảnh gốc đổi thành bản sửa của nó, giữ thư mục của ảnh gốc.
    const photos =
      size === 'edited'
        ? originals.flatMap((o) => (o.pairedBy ? [{ ...o.pairedBy, folder: o.folder }] : []))
        : originals;
    if (photos.length === 0) {
      throw new UnprocessableEntityException(
        size === 'edited'
          ? 'Chưa có ảnh chỉnh sửa nào'
          : scope === 'picked'
            ? 'Chưa có ảnh nào được chọn'
            : 'Album chưa có ảnh',
      );
    }

    // Nhiều thư mục thì giữ cấu trúc thư mục trong zip, để ảnh trùng tên ở hai thư mục không đè nhau.
    const multiFolder = new Set(photos.map((p) => p.folderId)).size > 1;
    const used = new Set<string>();
    const entries = photos.map((p) => {
      const base = size === 'web' ? p.fileName.replace(/\.[^.]+$/, '') + '.webp' : storedName(p);
      const name = uniqueName(multiFolder ? `${safeSegment(p.folder.name)}/${base}` : base, used);
      return { key: size === 'web' ? thumbKey(album.id, p.id, 1600) : p.storageKey, name };
    });
    const suffix = (scope === 'picked' ? '-da-chon' : '') + (size === 'edited' ? '-chinh-sua' : '');
    return { fileName: `${slugify(album.title)}${suffix}.zip`, entries };
  }

  /** Một ảnh: bản sửa nếu studio đã giao và ảnh có bản sửa, còn lại là ảnh gốc. */
  async photoFile(ctx: PublicContext, photoId: string): Promise<PhotoFile> {
    const { album } = ctx;
    if (!album.allowDownload) throw new ForbiddenException('Studio chưa cho phép tải ảnh của album này');
    const photo = await this.prisma.photo.findFirst({
      where: { id: photoId, albumId: album.id, kind: 'ORIGINAL' },
      include: { pairedBy: true },
    });
    if (!photo) throw new NotFoundException('Không tìm thấy ảnh');
    // Chưa giao thì bản sửa vẫn là việc nội bộ của studio, khách chỉ nhận ảnh gốc.
    const file = album.status === 'DELIVERED' && photo.pairedBy ? photo.pairedBy : photo;
    const fileName = storedName(file);
    const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
    return { key: file.storageKey, fileName, contentType: CONTENT_TYPES[ext] ?? 'application/octet-stream' };
  }

  /**
   * URL ký sẵn hạn ngắn để trình duyệt tải thẳng file từ kho: file gốc (tới 50MB mỗi ảnh)
   * không chảy qua tiến trình API, API chỉ kiểm tra quyền rồi chuyển hướng.
   */
  photoUrl(file: PhotoFile, contentDisposition: string): Promise<string> {
    return this.storage.presignDownload(file.key, contentDisposition, file.contentType);
  }

  /** Ghi zip vào `out`. Mỗi lần chỉ mở một kết nối tới S3 để album lớn không mở hàng trăm kết nối cùng lúc. */
  async stream(plan: ZipPlan, out: Writable): Promise<void> {
    // Ảnh JPEG/WebP đã nén sẵn: nén thêm chỉ tốn CPU mà không nhỏ đi.
    const archive = archiver('zip', { store: true });
    let clientGone = out.destroyed;
    const stopped = new Promise<never>((_, reject) => {
      archive.once('error', reject);
      // Khách huỷ tải hoặc rớt mạng: `out` đóng khi zip chưa ghi xong. Không dừng ở đây thì archiver
      // chờ mãi một đầu nhận không còn đọc, request treo và giữ luôn kết nối đang mở tới S3.
      out.once('close', () => {
        if (out.writableFinished) return;
        clientGone = true;
        reject(new Error('Đầu nhận đã đóng'));
      });
    });
    // Lỗi có thể tới lúc không có `await` nào đang chờ `stopped` (đang mở file kế tiếp, hoặc đã xong):
    // không được để nó thành unhandled rejection làm sập tiến trình.
    stopped.catch(() => undefined);

    let current: Readable | null = null;
    archive.pipe(out);
    try {
      for (const entry of plan.entries) {
        if (clientGone) throw new Error('Đầu nhận đã đóng');
        current = await this.storage.getStream(entry.key);
        archive.append(current, { name: entry.name });
        await Promise.race([once(archive, 'entry'), stopped]);
      }
      await Promise.race([archive.finalize(), stopped]);
    } catch (err) {
      archive.abort();
      // abort() không đóng stream đang đọc dở: tự đóng để trả kết nối S3.
      current?.destroy();
      if (clientGone) {
        this.logger.log(`Khách ngắt kết nối khi đang tải ${plan.fileName}`);
        return;
      }
      // Header đã gửi đi rồi, không đổi được mã lỗi: cắt kết nối để client thấy file tải hỏng.
      this.logger.error(`Tạo zip lỗi: ${String(err)}`);
      out.destroy(err instanceof Error ? err : new Error(String(err)));
    }
  }
}

/** Album giữ tên file studio đặt, nhưng bản server tạo luôn là JPEG: file tải về phải mang đuôi đúng để mở được. */
function storedName(photo: { fileName: string; storageKey: string }): string {
  if (!isDisplayKey(photo.storageKey) || /\.jpe?g$/i.test(photo.fileName)) return photo.fileName;
  return `${photo.fileName.replace(/\.[^.]+$/, '')}.jpg`;
}

function safeSegment(name: string): string {
  return name.replace(/[/\\]/g, '-').replace(/\p{Cc}/gu, '').trim() || 'thu-muc';
}

function uniqueName(name: string, used: Set<string>): string {
  let candidate = name;
  for (let i = 2; used.has(candidate.toLowerCase()); i++) {
    candidate = name.replace(/(\.[^./]+)?$/, ` (${i})$1`);
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

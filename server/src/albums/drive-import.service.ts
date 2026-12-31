import {
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ALLOWED_IMAGE_TYPES, ALLOWED_IMAGE_TYPES_MESSAGE, MAX_UPLOAD_BYTES, uploadFileNameSchema,
  type DriveImportJob, type DriveImportRequest } from '@trap-anh/shared';
import { isUniqueViolation } from '../common/prisma-errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { displayKey, originalsPrefix } from '../storage/storage-keys.js';
import { StorageService } from '../storage/storage.service.js';
import { AlbumsService } from './albums.service.js';
import { DriveTemporaryError, GoogleDrive, type DriveFile } from './google-drive.js';

const PREVIEW_MS = 30 * 60_000;
const HISTORY_MS = 7 * 24 * 60 * 60_000;
const LEASE_MS = 5 * 60_000;
const WORKER_TICK_MS = 2_000;
const IDLE_POLL_MS = 5 * 60_000;
const MAX_ATTEMPTS = 3;
const DUPLICATE = 'Thư mục đã có ảnh cùng tên';
const LOCKED = 'Album đã bắt đầu dọn ảnh';
const IN_PROGRESS = 'Album đang nhập ảnh từ Drive';
const TYPES = new Set<string>(ALLOWED_IMAGE_TYPES);

const jobSelect = {
  id: true, folderId: true, sourceName: true, status: true,
  items: { orderBy: { position: 'asc' }, select: { id: true, fileName: true, status: true, message: true } },
} satisfies Prisma.DriveImportSelect;
type WorkItem = Prisma.DriveImportItemGetPayload<{ include: { job: { include: { album: true } } } }>;
interface ItemResult {
  status: 'IMPORTED' | 'SKIPPED' | 'FAILED';
  message: string | null;
}

function previewError(file: DriveFile, validName: boolean): string | null {
  if (!TYPES.has(file.mimeType)) {
    return file.mimeType === 'application/vnd.google-apps.folder' ? 'Thư mục con' : ALLOWED_IMAGE_TYPES_MESSAGE;
  }
  if (!validName) return 'Tên file không hợp lệ';
  if (file.capabilities?.canDownload === false) return 'Google Drive không cho tải ảnh này';
  if (file.size !== undefined) {
    if (Number(file.size) > MAX_UPLOAD_BYTES) return 'Ảnh vượt quá 50MB';
    if (Number(file.size) === 0) return 'File rỗng';
  }
  return null;
}

@Injectable()
export class DriveImportService implements OnModuleDestroy {
  private readonly logger = new Logger(DriveImportService.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private nextCleanup = 0;
  private nextCheck = 0;
  private idlePollMs = IDLE_POLL_MS;

  constructor(
    private readonly prisma: PrismaService,
    private readonly drive: GoogleDrive,
    private readonly storage: StorageService,
    private readonly albums: AlbumsService,
  ) {}

  /** `idlePollMs` ngắn hơn khi chạy ở worker riêng: confirm() ở tiến trình web không đánh thức được worker. */
  start({ idlePollMs = IDLE_POLL_MS }: { idlePollMs?: number } = {}): void {
    if (!this.drive.enabled || this.timer) return;
    this.idlePollMs = idlePollMs;
    const tick = () => {
      if (this.running || Date.now() < this.nextCheck) return;
      this.running = true;
      this.nextCheck = Number.POSITIVE_INFINITY;
      void this.processQueue().then((checkAt) => {
        this.nextCheck = Math.min(this.nextCheck, checkAt);
      }).catch(() => {
        this.logger.error('Không xử lý được hàng đợi nhập ảnh Drive');
        this.nextCheck = Math.min(this.nextCheck, Date.now() + 10_000);
      }).finally(() => { this.running = false; });
    };
    this.timer = setInterval(tick, WORKER_TICK_MS).unref();
    tick();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
    delete this.timer;
  }

  async status(studioId: string, albumId: string) {
    await this.requireAlbum(this.prisma, studioId, albumId);
    if (!this.drive.enabled) return { enabled: false, job: null };
    const job = await this.prisma.driveImport.findFirst({
      where: { albumId, OR: [
        { status: { not: 'PREVIEW' } },
        { createdAt: { gt: new Date(Date.now() - PREVIEW_MS) } },
      ] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: jobSelect,
    });
    return { enabled: true, job };
  }

  async preview(studioId: string, albumId: string, input: DriveImportRequest): Promise<DriveImportJob> {
    await this.requireTarget(this.prisma, studioId, albumId, input.folderId);
    const running = await this.prisma.driveImport.findFirst({ where: { albumId, status: 'RUNNING' }, select: { id: true } });
    if (running) throw new ConflictException(IN_PROGRESS);
    const { sourceName, files } = await this.drive.inspect(input.url);
    const names = files.map((file) => uploadFileNameSchema.safeParse(file.name));
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.requireTarget(tx, studioId, albumId, input.folderId);
        await tx.driveImport.deleteMany({ where: { albumId, status: 'PREVIEW' } });
        const existing = await tx.photo.findMany({
          where: { albumId, folderId: input.folderId, kind: 'ORIGINAL',
            fileName: { in: names.flatMap((name) => name.success ? [name.data] : []) } },
          select: { fileName: true },
        });
        const duplicates = new Set(existing.map((photo) => photo.fileName));
        return tx.driveImport.create({
          data: {
            albumId, folderId: input.folderId, sourceName: sourceName.replace(/\p{Cc}/gu, ' ').slice(0, 255),
            items: { createMany: { data: files.map((file, position) => {
              const name = names[position];
              const fileName = name?.success ? name.data : file.name.replace(/\p{Cc}/gu, ' ').slice(0, 255);
              const message = previewError(file, Boolean(name?.success)) ?? (duplicates.has(fileName) ? DUPLICATE : null);
              return { position, fileName, driveId: file.id, mimeType: file.mimeType,
                resourceKeys: message ? null : file.resourceKeys, status: message ? 'SKIPPED' : 'PENDING', message };
            }) } },
          },
          select: jobSelect,
        });
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException(IN_PROGRESS);
      throw err;
    }
  }

  async confirm(studioId: string, albumId: string, id: string): Promise<DriveImportJob> {
    await this.requireAlbum(this.prisma, studioId, albumId);
    if (!this.drive.enabled) throw new ServiceUnavailableException('Chưa cấu hình nhập ảnh từ Google Drive');
    const confirmed = await this.prisma.$transaction(async (tx) => {
      const job = await tx.driveImport.findFirst({ where: { id, albumId }, select: jobSelect });
      if (!job) throw new NotFoundException('Không tìm thấy lượt nhập ảnh');
      if (job.status !== 'PREVIEW') return job;
      await this.requireTarget(tx, studioId, albumId, job.folderId);
      if (!job.items.some((item) => item.status === 'PENDING')) throw new ConflictException('Không có ảnh hợp lệ để nhập');
      const { count } = await tx.driveImport.updateMany({
        where: { id, status: 'PREVIEW', createdAt: { gt: new Date(Date.now() - PREVIEW_MS) } },
        data: { status: 'RUNNING' },
      });
      const current = await tx.driveImport.findUnique({ where: { id }, select: jobSelect });
      if (!current || (count === 0 && current.status === 'PREVIEW')) {
        throw new ConflictException('Lượt xem trước đã hết hạn. Hãy kiểm tra lại link.');
      }
      return current;
    });
    if (confirmed.status === 'RUNNING') this.nextCheck = 0;
    return confirmed;
  }

  async processQueue(): Promise<number> {
    const now = new Date();
    if (now.getTime() >= this.nextCleanup) {
      await this.prisma.driveImport.deleteMany({
        where: { OR: [
          { status: 'PREVIEW', createdAt: { lte: new Date(now.getTime() - PREVIEW_MS) } },
          { status: 'DONE', finishedAt: { lte: new Date(now.getTime() - HISTORY_MS) } },
        ] },
      });
      this.nextCleanup = now.getTime() + 60_000;
    }
    for (let i = 0; i < 10; i++) {
      const item = await this.prisma.driveImportItem.findFirst({
        where: { status: 'PENDING', availableAt: { lte: new Date() }, job: { status: 'RUNNING' } },
        orderBy: [{ availableAt: 'asc' }, { position: 'asc' }, { id: 'asc' }],
        include: { job: { include: { album: true } } },
      });
      if (!item) break;
      await this.processItem(item);
    }
    // Cũng hoàn tất các job mà tiến trình cũ đã ghi xong ảnh cuối trước khi bị dừng.
    await this.prisma.driveImport.updateMany({
      where: { status: 'RUNNING', items: { none: { status: 'PENDING' } } },
      data: { status: 'DONE', finishedAt: new Date() },
    });
    const next = await this.prisma.driveImportItem.findFirst({
      where: { status: 'PENDING', job: { status: 'RUNNING' } },
      orderBy: { availableAt: 'asc' },
      select: { availableAt: true },
    });
    const current = Date.now();
    return Math.max(current + WORKER_TICK_MS, Math.min(current + this.idlePollMs, next?.availableAt.getTime() ?? Infinity));
  }

  private async processItem(item: WorkItem): Promise<void> {
    const where = { id: item.id, status: 'PENDING' as const, attempts: item.attempts + 1 };
    const lease = () => new Date(Date.now() + LEASE_MS);
    const claim = await this.prisma.driveImportItem.updateMany({
      where: { ...where, attempts: item.attempts, availableAt: { lte: new Date() } },
      data: { attempts: { increment: 1 }, availableAt: lease() },
    });
    if (claim.count === 0) return;

    let renewal: Promise<unknown> | undefined;
    const heartbeat = setInterval(() => {
      renewal ??= this.prisma.driveImportItem.updateMany({ where, data: { availableAt: lease() } }).catch(() => {
        this.logger.warn(`Không gia hạn được lượt xử lý ảnh Drive ${item.id}`);
      }).finally(() => { renewal = undefined; });
    }, 30_000).unref();
    let result: ItemResult;
    const key = `${originalsPrefix(item.job.albumId)}${item.id}`;
    try {
      try {
        result = await this.importItem(item, key);
      } finally {
        clearInterval(heartbeat);
        await renewal;
      }
    } catch (err) {
      const retryable = err instanceof DriveTemporaryError || !(err instanceof HttpException);
      if (retryable && where.attempts < MAX_ATTEMPTS) {
        await this.prisma.driveImportItem.updateMany({
          where, data: { availableAt: new Date(Date.now() + 3_000 * 2 ** item.attempts) },
        });
        return;
      }
      // Giữ ảnh nếu finalize đã commit trước khi có lỗi ở bước trả kết quả.
      if (await this.prisma.photo.findFirst({ where: { storageKey: { in: [key, displayKey(key)] } }, select: { id: true } })) {
        result = { status: 'IMPORTED', message: null };
      } else {
        await this.storage.deleteKeys([key], AbortSignal.timeout(15_000)).catch(() => {
          this.logger.warn(`Còn file nhập Drive cần dọn cho ảnh ${item.id}`);
        });
        if (err instanceof ConflictException && await this.findDuplicate(item)) {
          result = { status: 'SKIPPED', message: DUPLICATE };
        } else {
          result = { status: 'FAILED', message: err instanceof HttpException ? err.message : 'Không lưu được ảnh. Vui lòng thử lại.' };
        }
      }
    }
    await this.prisma.driveImportItem.updateMany({
      where, data: { ...result, resourceKeys: null },
    });
  }

  private async importItem(item: WorkItem, key: string): Promise<ItemResult> {
    const { albumId, folderId, album } = item.job;
    if (album.filesPurgeStartedAt) return { status: 'FAILED', message: LOCKED };
    const existing = await this.findDuplicate(item);
    if (existing) return [key, displayKey(key)].includes(existing.storageKey)
      ? { status: 'IMPORTED', message: null }
      : { status: 'SKIPPED', message: DUPLICATE };
    if (await this.storage.headSize(key, AbortSignal.timeout(15_000)) === null) {
      const bytes = await this.drive.download(item);
      await this.storage.put(key, bytes, item.mimeType, AbortSignal.timeout(45_000));
    }
    await this.albums.finalizeUpload(album.studioId, albumId, { fileName: item.fileName, folderId, key, kind: 'ORIGINAL' });
    return { status: 'IMPORTED', message: null };
  }

  private findDuplicate(item: WorkItem) {
    return this.prisma.photo.findFirst({
      where: { folderId: item.job.folderId, fileName: item.fileName, kind: 'ORIGINAL' },
      select: { storageKey: true },
    });
  }

  private async requireTarget(db: Prisma.TransactionClient, studioId: string, albumId: string, folderId: string): Promise<void> {
    const album = await this.requireAlbum(db, studioId, albumId);
    if (album.filesPurgeStartedAt) throw new ConflictException(LOCKED);
    if (!await db.folder.findFirst({ where: { id: folderId, albumId }, select: { id: true } })) {
      throw new NotFoundException('Không tìm thấy thư mục trong album');
    }
  }

  private async requireAlbum(db: Prisma.TransactionClient, studioId: string, albumId: string) {
    const album = await db.album.findFirst({
      where: { id: albumId, studioId }, select: { filesPurgeStartedAt: true },
    });
    if (!album) throw new NotFoundException('Không tìm thấy album');
    return album;
  }
}

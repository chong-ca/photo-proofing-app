import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import type { z } from 'zod';
import {
  albumCodePrefix, albumsPerMonthLimit, DEFAULT_COVER_POSITION, defaultStorageExpiry, EDITED_MATCH_REQUIRED, editedNameStems, nextAlbumCode, startOfVnMonth, templateSelectionDeadline, STORAGE_NOTICE_MS, STORAGE_RETENTION_MS, uploadNameStem,
} from '@trap-anh/shared';
import type {
  AlbumCover,
  AlbumDetail,
  AlbumStatus,
  AlbumSummary,
  StudioPhoto,
  createAlbumRequestSchema,
  finalizeUploadRequestSchema,
  Folder,
  NextAlbumCode,
  Photo,
  presignUploadRequestSchema,
  PresignUploadResponse,
  SelectAlbumCover,
  updateAlbumRequestSchema,
} from '@trap-anh/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { albumPrefix, editedPrefix, originalsPrefix, THUMB_WIDTHS, thumbKey } from '../storage/storage-keys.js';
import type { Album, Photo as PhotoRow, Prisma } from '../generated/prisma/client.js';
import { isForeignKeyViolation, isRecordNotFound, isUniqueViolation } from '../common/prisma-errors.js';
import { hashSecret } from '../auth/password.js';
import { findDefaultPlan } from '../admin/default-plan.js';
import { enqueueAlbumEmail } from '../album-email/album-email-events.js';
import { AlbumEmailTransport } from '../album-email/album-email.transport.js';
import { closedReason } from '../public/selection-state.js';
import { latestExtraPhotoRequest, toExtraPhotoRequest } from './extra-photos.service.js';
import { PhotoIngestService } from './photo-ingest.service.js';
import { coverPosition, coverUrl, photoUrls } from './photo-urls.js';

type CreateInput = z.output<typeof createAlbumRequestSchema>;
type UpdateInput = z.output<typeof updateAlbumRequestSchema>;
type PresignInput = z.output<typeof presignUploadRequestSchema>;
type FinalizeInput = z.output<typeof finalizeUploadRequestSchema>;

export const DEFAULT_FOLDER_NAME = 'Ảnh';
const EXT_BY_TYPE: Record<PresignInput['files'][number]['contentType'], string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

const ALBUM_NOT_FOUND = 'Không tìm thấy album';
const ALBUM_PACKAGE_NOT_FOUND = 'Không tìm thấy gói chụp';
const newestAlbumFirst = [{ createdAt: 'desc' }, { id: 'desc' }] satisfies Prisma.AlbumOrderByWithRelationInput[];
const albumPackageInclude = { albumTemplate: { select: { id: true, name: true, color: true } } } satisfies Prisma.AlbumInclude;
type AlbumWithPackage = Prisma.AlbumGetPayload<{ include: typeof albumPackageInclude }>;

async function findAlbumPackage(db: Pick<Prisma.TransactionClient, 'albumTemplate'>, studioId: string, id?: string | null) {
  if (!id) return null;
  const template = await db.albumTemplate.findFirst({
    where: { id, studioId },
    select: { id: true, quota: true, gatePhotoCount: true, tablePhotoCount: true },
  });
  if (!template) throw new NotFoundException(ALBUM_PACKAGE_NOT_FOUND);
  return template;
}

const studioPhotoInclude = {
  picks: { select: { chooserId: true } },
  _count: { select: { comments: true } },
  pairedBy: true,
} satisfies Prisma.PhotoInclude;
type StudioPhotoRow = Prisma.PhotoGetPayload<{ include: typeof studioPhotoInclude }>;

interface AlbumStats {
  photoCount: number;
  pickedCount: number;
  editedCount: number;
  /** Ảnh gốc đầu tiên theo tên: làm ảnh bìa khi studio chưa chọn. */
  firstPhotoId: string | null;
}

@Injectable()
export class AlbumsService {
  private readonly logger = new Logger(AlbumsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly ingestion: PhotoIngestService,
    private readonly email: AlbumEmailTransport,
  ) {}

  async list(studioId: string, status?: AlbumStatus): Promise<AlbumSummary[]> {
    const albums = await this.prisma.album.findMany({
      where: { studioId, ...(status ? { status } : {}) },
      orderBy: newestAlbumFirst,
      include: albumPackageInclude,
    });
    const stats = await this.statsFor(albums.map((a) => a.id));
    return Promise.all(albums.map((a) => this.toSummary(a, stats.get(a.id) ?? emptyStats())));
  }

  async get(studioId: string, albumId: string): Promise<AlbumDetail> {
    const album = await this.prisma.album.findFirst({
      where: { id: albumId, studioId },
      include: {
        ...albumPackageInclude,
        folders: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        choosers: { orderBy: { createdAt: 'asc' } },
        extraPhotoRequests: latestExtraPhotoRequest,
      },
    });
    if (!album) throw new NotFoundException(ALBUM_NOT_FOUND);
    const photos = await this.prisma.photo.findMany({
      where: { albumId: album.id, kind: 'ORIGINAL' },
      orderBy: [{ fileName: 'asc' }],
      include: studioPhotoInclude,
    });
    const stats: AlbumStats = {
      photoCount: photos.length,
      pickedCount: photos.filter((p) => p.picks.length > 0).length,
      editedCount: photos.filter((p) => p.pairedBy !== null).length,
      firstPhotoId: photos[0]?.id ?? null,
    };
    return {
      ...(await this.toSummary(album, stats)),
      gatePhotoCount: album.gatePhotoCount,
      tablePhotoCount: album.tablePhotoCount,
      welcomeMessage: album.welcomeMessage,
      ...(album.extraPhotoRequests[0] ? { extraPhotoRequest: toExtraPhotoRequest(album.extraPhotoRequests[0]) } : {}),
      folders: album.folders.map(toFolder),
      photos: await Promise.all(photos.map((p) => this.toStudioPhoto(p, album.filesPurgeStartedAt !== null))),
      choosers: album.choosers.map((c) => ({ id: c.id, displayName: c.displayName })),
    };
  }

  /** Mã và thiết lập điền sẵn cho form tạo album. */
  async nextCode(studioId: string, now: Date): Promise<NextAlbumCode> {
    const [rows, latest] = await Promise.all([
      this.prisma.album.findMany({
        where: { studioId, code: { startsWith: albumCodePrefix(now) } },
        select: { code: true },
      }),
      this.prisma.album.findFirst({
        where: { studioId },
        orderBy: newestAlbumFirst,
        select: { quota: true, selectionDeadline: true, storageExpiresAt: true, allowDownload: true, createdAt: true },
      }),
    ]);
    const code = nextAlbumCode(now, rows.map((row) => row.code));
    if (!latest) return { code };
    return {
      code,
      defaults: {
        quota: latest.quota,
        selectionDeadline: latest.selectionDeadline?.toISOString() ?? null,
        storageExpiresAt: latest.storageExpiresAt?.toISOString() ?? null,
        allowDownload: latest.allowDownload,
        createdAt: latest.createdAt.toISOString(),
      },
    };
  }

  async create(studioId: string, input: CreateInput, now: Date): Promise<AlbumDetail> {
    const selection = toDate(input.selectionDays === undefined
      ? input.selectionDeadline
      : templateSelectionDeadline(now, input.selectionDays));
    const storage = input.storageExpiresAt === undefined ? defaultStorageExpiry(now) : toDate(input.storageExpiresAt);
    // Schema đã kiểm khi cả hai được gửi; ở đây kiểm thêm trường hợp hạn lưu trữ là mặc định.
    if (selection && storage && storage <= selection) {
      throw new BadRequestException('Hạn lưu trữ phải sau hạn chọn ảnh');
    }
    try {
      const album = await this.prisma.$transaction(async (tx) => {
        await assertAlbumQuota(tx, studioId, now);
        const template = await findAlbumPackage(tx, studioId, input.albumTemplateId);
        const created = await tx.album.create({
          data: {
            studioId,
            code: input.code,
            title: input.title,
            welcomeMessage: input.welcomeMessage ?? null,
            quota: input.quota,
            gatePhotoCount: input.gatePhotoCount ?? template?.gatePhotoCount ?? 0,
            tablePhotoCount: input.tablePhotoCount ?? template?.tablePhotoCount ?? 0,
            albumTemplateId: template?.id ?? null,
            appliedPackageQuota: template?.quota ?? null,
            selectionDeadline: selection,
            storageExpiresAt: storage,
            allowDownload: input.allowDownload,
            pin: input.pin,
            pinHash: input.pin ? await hashSecret(input.pin) : null,
            publicToken: randomBytes(24).toString('base64url'),
          },
        });
        const names = input.folderNames?.length ? input.folderNames : [DEFAULT_FOLDER_NAME];
        await tx.folder.createMany({
          data: names.map((name, sortOrder) => ({ albumId: created.id, name, sortOrder })),
        });
        return created;
      });
      return this.get(studioId, album.id);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Mã album đã tồn tại trong studio');
      if (input.albumTemplateId && isForeignKeyViolation(err)) throw new NotFoundException(ALBUM_PACKAGE_NOT_FOUND);
      throw err;
    }
  }

  async update(studioId: string, albumId: string, input: UpdateInput): Promise<AlbumDetail> {
    const album = await this.requireAlbum(studioId, albumId);

    // Kiểm tra lại thứ tự hạn khi chỉ gửi một trong hai: schema chỉ thấy phần được gửi lên.
    const selection = input.selectionDeadline === undefined ? album.selectionDeadline : toDate(input.selectionDeadline);
    const storage = input.storageExpiresAt === undefined ? album.storageExpiresAt : toDate(input.storageExpiresAt);
    if (album.filesPurgeStartedAt && storage?.getTime() !== album.storageExpiresAt?.getTime()) {
      throw new ConflictException('Album đã bắt đầu dọn ảnh, không thể đổi hạn lưu trữ');
    }
    if (selection && storage && storage <= selection) {
      throw new BadRequestException('Hạn lưu trữ phải sau hạn chọn ảnh');
    }

    const data: Prisma.AlbumUncheckedUpdateInput = {};
    if (input.code !== undefined) data.code = input.code;
    if (input.title !== undefined) data.title = input.title;
    if (input.welcomeMessage !== undefined) data.welcomeMessage = input.welcomeMessage;
    if (input.quota !== undefined) data.quota = input.quota;
    if (input.gatePhotoCount !== undefined) data.gatePhotoCount = input.gatePhotoCount;
    if (input.tablePhotoCount !== undefined) data.tablePhotoCount = input.tablePhotoCount;
    if (input.albumTemplateId !== undefined && input.albumTemplateId !== album.albumTemplateId) {
      const template = await findAlbumPackage(this.prisma, studioId, input.albumTemplateId);
      data.albumTemplateId = template?.id ?? null;
      data.appliedPackageQuota = template?.quota ?? null;
    }
    if (input.allowDownload !== undefined) data.allowDownload = input.allowDownload;
    if (input.selectionDeadline !== undefined) data.selectionDeadline = selection;
    if (input.storageExpiresAt !== undefined) data.storageExpiresAt = storage;
    if (input.pin !== undefined) {
      data.pin = input.pin;
      data.pinHash = input.pin === null ? null : await hashSecret(input.pin);
    }
    if (input.coverPhotoId !== undefined) {
      if (input.coverPhotoId !== null) await this.requireOriginal(album.id, input.coverPhotoId);
      data.coverPhotoId = input.coverPhotoId;
      data.coverPositionX = DEFAULT_COVER_POSITION.x;
      data.coverPositionY = DEFAULT_COVER_POSITION.y;
    }

    try {
      await this.prisma.album.update({
        where: {
          id: album.id,
          // Kiểm tra lại ngay khi ghi để job đánh dấu song song không lọt thao tác đổi hạn.
          ...(input.storageExpiresAt === undefined
            ? {}
            : { OR: [{ filesPurgeStartedAt: null }, { storageExpiresAt: storage }] }),
        },
        data,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Mã album đã tồn tại trong studio');
      if (input.albumTemplateId && isForeignKeyViolation(err)) throw new NotFoundException(ALBUM_PACKAGE_NOT_FOUND);
      if (isRecordNotFound(err)) {
        // Album có thể đã bị xoá, hoặc đã bị đánh dấu trong lúc request đang chạy.
        const current = await this.requireAlbum(studioId, albumId);
        if (input.storageExpiresAt !== undefined && current.filesPurgeStartedAt) {
          throw new ConflictException('Album đã bắt đầu dọn ảnh, không thể đổi hạn lưu trữ');
        }
      }
      throw err;
    }
    return this.get(studioId, albumId);
  }

  async selectCover(studioId: string, albumId: string, input: SelectAlbumCover): Promise<AlbumCover> {
    const { coverPhotoId, coverPosition = DEFAULT_COVER_POSITION } = input;
    const album = await this.requireAlbum(studioId, albumId);
    this.requireUploadable(album);
    await this.requireOriginal(album.id, coverPhotoId);
    const url = await coverUrl(this.storage, { id: album.id, coverPhotoId });
    const saved = await this.prisma.album.updateMany({
      where: { id: album.id, studioId, filesPurgeStartedAt: null },
      data: { coverPhotoId, coverPositionX: coverPosition.x, coverPositionY: coverPosition.y },
    }).catch((err: unknown) => {
      if (isForeignKeyViolation(err)) throw new NotFoundException('Không tìm thấy ảnh');
      throw err;
    });
    if (!saved.count) {
      this.requireUploadable(await this.requireAlbum(album.studioId, album.id));
      throw new ConflictException('Không thể lưu ảnh bìa, vui lòng thử lại');
    }
    return { coverPhotoId, coverUrl: url, coverPosition };
  }

  async remove(studioId: string, albumId: string): Promise<void> {
    const album = await this.requireAlbum(studioId, albumId);
    await this.prisma.album.delete({ where: { id: album.id } });
    try {
      await this.storage.deletePrefix(albumPrefix(album.id));
    } catch (err) {
      // DB đã xoá: khách không còn truy cập được. File sót trên S3 để job dọn dẹp xử lý sau.
      this.logger.warn(`Album ${album.id} đã xoá nhưng còn file trên S3: ${String(err)}`);
    }
  }

  /** DRAFT → SENT: từ lúc này link khách mới mở được. */
  async send(studioId: string, albumId: string): Promise<AlbumDetail> {
    const album = await this.requireAlbum(studioId, albumId);
    if (album.status !== 'DRAFT') throw new ConflictException('Album đã được gửi trước đó');
    if ((await this.prisma.photo.count({ where: { albumId: album.id, kind: 'ORIGINAL' } })) === 0) {
      throw new UnprocessableEntityException('Album chưa có ảnh nào để gửi');
    }
    // Điều kiện status trong WHERE: hai lần bấm "Gửi" đồng thời chỉ một lần có hiệu lực.
    await this.prisma.album.updateMany({ where: { id: album.id, status: 'DRAFT' }, data: { status: 'SENT' } });
    return this.get(studioId, albumId);
  }

  /** Studio khoá tạm khi khách đang chọn: khách vẫn xem được nhưng không chọn, góp ý hay chốt. */
  async lock(studioId: string, albumId: string): Promise<AlbumDetail> {
    const album = await this.requireAlbum(studioId, albumId);
    if (album.status !== 'SENT' && album.status !== 'SELECTING') {
      throw new ConflictException('Chỉ khoá được album đang gửi khách chọn');
    }
    // Điều kiện trong WHERE: hai lần bấm "Khoá" đồng thời, hoặc khách chốt đúng lúc đó, chỉ một bên có hiệu lực.
    const { count } = await this.prisma.album.updateMany({
      where: { id: album.id, status: { in: ['SENT', 'SELECTING'] }, lockedAt: null },
      data: { lockedAt: new Date() },
    });
    if (count === 0) throw new ConflictException('Album đang bị khoá');
    return this.get(studioId, albumId);
  }

  /** Mở lại cho khách chọn sau khi đã chốt hoặc bị khoá. Lựa chọn cũ được giữ nguyên. */
  async unlock(studioId: string, albumId: string): Promise<AlbumDetail> {
    const album = await this.requireAlbum(studioId, albumId);
    if (album.status !== 'SUBMITTED' && album.lockedAt === null) {
      throw new ConflictException('Album đang không bị khoá');
    }
    if (album.status === 'EDITING' || album.status === 'DELIVERED') {
      throw new ConflictException('Album đã sang khâu chỉnh sửa, không mở lại cho chọn được');
    }
    // Album khoá khi chưa ai vào chọn (SENT) thì mở khoá vẫn là SENT; chỉ album đã chốt mới quay về SELECTING.
    const data: Prisma.AlbumUpdateInput = album.status === 'SUBMITTED' ? { status: 'SELECTING', lockedAt: null } : { lockedAt: null };
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.album.updateMany({
        where: { id: album.id, status: album.status, submittedAt: album.submittedAt, lockedAt: album.lockedAt },
        data,
      });
      if (!count) throw new ConflictException('Trạng thái album đã thay đổi. Hãy tải lại và thử lại.');
      if (this.email.origin && album.status === 'SUBMITTED' && album.submittedAt) {
        const reopened = await tx.album.findUniqueOrThrow({ where: { id: album.id } });
        const now = new Date();
        if (!closedReason(reopened, now) && (!reopened.storageExpiresAt || reopened.storageExpiresAt > now) &&
          !reopened.filesPurgeStartedAt) {
          await enqueueAlbumEmail(tx, reopened, { kind: 'REOPENED', referenceAt: album.submittedAt }, now);
        }
      }
    });
    return this.get(studioId, albumId);
  }

  /** SUBMITTED → EDITING: studio nhận danh sách và bắt đầu chỉnh sửa. Từ đây không mở lại cho chọn. */
  async startEditing(studioId: string, albumId: string): Promise<AlbumDetail> {
    const album = await this.requireAlbum(studioId, albumId);
    const { count } = await this.prisma.album.updateMany({
      where: { id: album.id, status: 'SUBMITTED' },
      data: { status: 'EDITING' },
    });
    if (count === 0) throw new ConflictException('Chỉ chuyển sang chỉnh sửa khi khách đã chốt ảnh');
    return this.get(studioId, albumId);
  }

  /** EDITING → DELIVERED: khách xem và tải được bản chỉnh sửa. */
  async deliver(studioId: string, albumId: string): Promise<AlbumDetail> {
    await this.prisma.$transaction(async (tx) => {
      // Chờ thao tác tải lên hoặc xoá ảnh đang chạy trước khi kiểm tra album có bản chỉnh.
      await tx.$queryRaw`SELECT id FROM album WHERE id = ${albumId}::uuid AND studio_id = ${studioId}::uuid FOR UPDATE`;
      const album = await tx.album.findFirst({ where: { id: albumId, studioId } });
      if (!album) throw new NotFoundException(ALBUM_NOT_FOUND);
      if (album.status !== 'EDITING') throw new ConflictException('Chỉ giao ảnh khi album đang ở khâu chỉnh sửa');
      if (!(await tx.photo.count({ where: { albumId, kind: 'EDITED' } }))) {
        throw new UnprocessableEntityException('Chưa có ảnh chỉnh sửa nào để giao');
      }
      await tx.album.update({ where: { id: albumId }, data: { status: 'DELIVERED' } });
    });
    return this.get(studioId, albumId);
  }

  async createFolder(studioId: string, albumId: string, name: string): Promise<Folder> {
    const album = await this.requireAlbum(studioId, albumId);
    const count = await this.prisma.folder.count({ where: { albumId: album.id } });
    try {
      return toFolder(await this.prisma.folder.create({ data: { albumId: album.id, name, sortOrder: count } }));
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Tên thư mục đã tồn tại trong album');
      throw err;
    }
  }

  async presignUploads(studioId: string, albumId: string, input: PresignInput): Promise<PresignUploadResponse> {
    const album = await this.requireAlbum(studioId, albumId);
    this.requireUploadable(album);
    if (input.folderId !== undefined) await this.requireFolder(album.id, input.folderId);
    const prefix = input.kind === 'EDITED' ? editedPrefix(album.id) : originalsPrefix(album.id);
    const uploads = await Promise.all(
      input.files.map(async (f) => {
        const key = `${prefix}${randomUUID()}${EXT_BY_TYPE[f.contentType]}`;
        return { fileName: f.fileName, key, url: await this.storage.presignPut(key, f.contentType) };
      }),
    );
    // Một lượt ký có thể trùng với lúc job đánh dấu. Chỉ trả URL nếu album vẫn nhận upload.
    this.requireUploadable(await this.requireAlbum(studioId, albumId));
    return { uploads };
  }

  async finalizeUpload(
    studioId: string,
    albumId: string,
    input: FinalizeInput,
  ): Promise<{ created: boolean; photo: Photo }> {
    const album = await this.requireAlbum(studioId, albumId);
    this.requireUploadable(album);
    if (input.folderId !== undefined) await this.requireFolder(album.id, input.folderId);
    // Chỉ nhận key do server cấp cho đúng album và đúng loại ảnh, để studio không trỏ được vào file khác.
    const prefix = input.kind === 'EDITED' ? editedPrefix(album.id) : originalsPrefix(album.id);
    if (!input.key.startsWith(prefix) || input.key.includes('..')) {
      throw new NotFoundException('Không tìm thấy file upload');
    }

    let target: { folderId: string; pairedPhotoId?: string };
    if (input.kind === 'EDITED') {
      // Client gọi lại cùng key (retry): trả bản đã ghép, đừng xoá nhầm nó như "bản cũ".
      const existing = await this.prisma.photo.findUnique({ where: { storageKey: input.key } });
      if (existing) {
        if (input.originalPhotoId && existing.pairedPhotoId !== input.originalPhotoId) {
          throw new ConflictException('File đã được ghép với ảnh gốc khác');
        }
        return { created: false, photo: await this.toPhoto(existing) };
      }
      const original = input.originalPhotoId
        ? await this.prisma.photo.findFirst({
            where: { id: input.originalPhotoId, albumId, kind: 'ORIGINAL' },
            select: { id: true, folderId: true },
          })
        : await this.findOriginalFor(album.id, input.fileName, input.folderId, input.key);
      if (!original) {
        await this.discardUnmatchedEdit(input.key);
        throw new NotFoundException({ message: 'Không tìm thấy ảnh gốc trong album', reason: EDITED_MATCH_REQUIRED });
      }
      target = { folderId: original.folderId, pairedPhotoId: original.id };
    } else {
      if (input.folderId === undefined) throw new NotFoundException('Không tìm thấy thư mục trong album');
      target = { folderId: input.folderId };
    }

    const result = await this.ingestion.ingest({
      albumId: album.id,
      fileName: input.fileName,
      key: input.key,
      kind: input.kind,
      ...target,
    });
    switch (result.kind) {
      case 'missing':
        throw new NotFoundException('Chưa có file trên kho lưu trữ, hãy upload trước khi hoàn tất');
      case 'duplicate-name':
        throw new ConflictException(`Thư mục đã có ảnh tên "${input.fileName}"`);
      case 'created':
      case 'existing':
        if (input.originalPhotoId && result.photo.pairedPhotoId !== input.originalPhotoId) {
          throw new ConflictException('File đã được ghép với ảnh gốc khác');
        }
        return { created: result.kind === 'created', photo: await this.toPhoto(result.photo) };
    }
  }

  private requireUploadable(album: Album): void {
    if (album.filesPurgeStartedAt) {
      throw new ConflictException('Album đã bắt đầu dọn ảnh, không thể tải ảnh lên');
    }
  }

  async removePhoto(studioId: string, albumId: string, photoId: string): Promise<void> {
    const photos = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM album WHERE id = ${albumId}::uuid AND studio_id = ${studioId}::uuid FOR UPDATE`;
      const photo = await tx.photo.findFirst({
        where: { id: photoId, albumId, album: { studioId } },
        include: { pairedBy: true },
      });
      if (!photo) throw new NotFoundException('Không tìm thấy ảnh');
      // Xoá ảnh gốc thì xoá luôn bản chỉnh sửa của nó.
      const removals = photo.pairedBy ? [photo.pairedBy, photo] : [photo];
      await tx.photo.deleteMany({ where: { id: { in: removals.map((p) => p.id) } } });
      return removals;
    });
    try {
      await this.storage.deleteKeys(
        photos.flatMap((p) => [p.storageKey, ...THUMB_WIDTHS.map((width) => thumbKey(albumId, p.id, width))]),
      );
    } catch (err) {
      this.logger.warn(`Đã xoá ${photos.length} ảnh nhưng còn file trên S3: ${String(err)}`);
    }
  }

  /**
   * Ghép theo tên cùng album, ưu tiên tên nguyên vẹn trước khi thử bỏ hậu tố xuất ảnh.
   */
  private async findOriginalFor(
    albumId: string,
    fileName: string,
    folderId: string | undefined,
    key: string,
  ): Promise<{ id: string; folderId: string }> {
    const [shown, fallback] = editedNameStems(fileName);
    const rows = await this.prisma.photo.findMany({
      where: { albumId, kind: 'ORIGINAL', fileName: { startsWith: fallback ?? shown, mode: 'insensitive' } },
      select: { id: true, folderId: true, fileName: true },
    });
    const matchingStem = (stem: string) => {
      const base = stem.toLowerCase();
      return rows.filter((photo) => uploadNameStem(photo.fileName) === base);
    };
    const exact = matchingStem(shown);
    const candidates = exact.length === 0 && fallback ? matchingStem(fallback) : exact;
    const narrowed = candidates.length === 1 || !folderId ? candidates : candidates.filter((p) => p.folderId === folderId);
    const [match] = narrowed;
    if (match && narrowed.length === 1) return match;

    await this.discardUnmatchedEdit(key);
    if (candidates.length > 1) {
      throw new ConflictException({
        message: `Có nhiều ảnh gốc tên "${shown}", hãy chọn ảnh gốc để ghép`,
        reason: EDITED_MATCH_REQUIRED,
      });
    }
    throw new UnprocessableEntityException({
      message: `Không có ảnh gốc tên "${shown}" để ghép bản chỉnh sửa`,
      reason: EDITED_MATCH_REQUIRED,
    });
  }

  private async discardUnmatchedEdit(key: string): Promise<void> {
    await this.storage.deleteKeys([key]).catch((err: unknown) => {
      this.logger.warn(`Không xoá được bản sửa không ghép được ${key}: ${String(err)}`);
    });
  }

  // Album của studio khác trả 404 chứ không phải 403, để không lộ việc album đó tồn tại.
  private async requireAlbum(studioId: string, albumId: string): Promise<Album> {
    const album = await this.prisma.album.findFirst({ where: { id: albumId, studioId } });
    if (!album) throw new NotFoundException(ALBUM_NOT_FOUND);
    return album;
  }

  private async requireOriginal(albumId: string, photoId: string): Promise<void> {
    const photo = await this.prisma.photo.findFirst({ where: { id: photoId, albumId, kind: 'ORIGINAL' } });
    if (!photo) throw new NotFoundException('Không tìm thấy ảnh');
  }

  private async statsFor(albumIds: string[]): Promise<Map<string, AlbumStats>> {
    const stats = new Map<string, AlbumStats>(albumIds.map((id) => [id, emptyStats()]));
    if (albumIds.length === 0) return stats;
    const [byKind, picked, first] = await Promise.all([
      this.prisma.photo.groupBy({ by: ['albumId', 'kind'], where: { albumId: { in: albumIds } }, _count: { _all: true } }),
      this.prisma.photo.groupBy({
        by: ['albumId'],
        where: { albumId: { in: albumIds }, kind: 'ORIGINAL', picks: { some: {} } },
        _count: { _all: true },
      }),
      this.prisma.photo.findMany({
        where: { albumId: { in: albumIds }, kind: 'ORIGINAL' },
        distinct: ['albumId'],
        orderBy: [{ albumId: 'asc' }, { fileName: 'asc' }],
        select: { albumId: true, id: true },
      }),
    ]);
    for (const row of byKind) {
      const s = stats.get(row.albumId);
      if (!s) continue;
      if (row.kind === 'ORIGINAL') s.photoCount = row._count._all;
      else s.editedCount = row._count._all;
    }
    for (const row of picked) {
      const s = stats.get(row.albumId);
      if (s) s.pickedCount = row._count._all;
    }
    for (const row of first) {
      const s = stats.get(row.albumId);
      if (s) s.firstPhotoId = row.id;
    }
    return stats;
  }

  private async requireFolder(albumId: string, folderId: string): Promise<void> {
    const folder = await this.prisma.folder.findFirst({ where: { id: folderId, albumId } });
    if (!folder) throw new NotFoundException('Không tìm thấy thư mục trong album');
  }

  private async toSummary(album: AlbumWithPackage, stats: AlbumStats): Promise<AlbumSummary> {
    return {
      id: album.id,
      code: album.code,
      title: album.title,
      status: album.status,
      quota: album.quota,
      albumPackage: album.albumTemplate ? {
        ...album.albumTemplate,
        quota: album.appliedPackageQuota,
        customized: album.quota !== album.appliedPackageQuota,
      } : null,
      selectionDeadline: album.selectionDeadline?.toISOString() ?? null,
      storageExpiresAt: album.storageExpiresAt?.toISOString() ?? null,
      storageCleanup: storageCleanup(album),
      allowDownload: album.allowDownload,
      hasPin: album.pinHash !== null,
      pin: album.pin,
      lockedAt: album.lockedAt?.toISOString() ?? null,
      publicToken: album.publicToken,
      photoCount: stats.photoCount,
      pickedCount: stats.pickedCount,
      editedCount: stats.editedCount,
      coverPhotoId: album.coverPhotoId,
      coverUrl: album.filesPurgeStartedAt ? null : await coverUrl(this.storage, album, stats.firstPhotoId),
      coverPosition: coverPosition(album),
      submittedAt: album.submittedAt?.toISOString() ?? null,
      createdAt: album.createdAt.toISOString(),
    };
  }

  private async toPhoto(p: PhotoRow): Promise<Photo> {
    return { ...photoMetadata(p), ...(await photoUrls(this.storage, p.albumId, p)) };
  }

  private async toStudioPhoto(p: StudioPhotoRow, filesUnavailable: boolean): Promise<StudioPhoto> {
    const urls = (photo: PhotoRow) => filesUnavailable
      ? { thumbUrl: null, previewUrl: null }
      : photoUrls(this.storage, p.albumId, photo);
    const edited = p.pairedBy;
    return {
      ...photoMetadata(p),
      ...(await urls(p)),
      pickedBy: p.picks.map((x) => x.chooserId),
      gatePrint: p.gatePrint,
      tablePrint: p.tablePrint,
      commentCount: p._count.comments,
      edited: edited
        ? { id: edited.id, fileName: edited.fileName, ...(await urls(edited)) }
        : null,
    };
  }
}

function photoMetadata(p: PhotoRow): Omit<Photo, 'thumbUrl' | 'previewUrl' | 'mobilePreviewUrl'> {
  return {
    id: p.id,
    folderId: p.folderId,
    fileName: p.fileName,
    width: p.width,
    height: p.height,
    takenAt: p.takenAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    sizeBytes: Number(p.sizeBytes),
    kind: p.kind,
  };
}

function storageCleanup(album: Album): AlbumSummary['storageCleanup'] {
  if (album.filesPurgedAt) return { state: 'purged', purgedAt: album.filesPurgedAt.toISOString() };
  if (album.filesPurgeStartedAt) return { state: 'in-progress' };
  if (!album.storageExpiresAt || !album.filesPurgeNoticeAt) return null;
  const eligibleAt = Math.max(
    Math.max(album.storageExpiresAt.getTime(), album.updatedAt.getTime()) + STORAGE_RETENTION_MS,
    album.filesPurgeNoticeAt.getTime() + STORAGE_NOTICE_MS,
  );
  return eligibleAt <= Date.now() + STORAGE_NOTICE_MS
    ? { state: 'scheduled', eligibleAt: new Date(eligibleAt).toISOString() }
    : null;
}

function emptyStats(): AlbumStats {
  return { photoCount: 0, pickedCount: 0, editedCount: 0, firstPhotoId: null };
}

function toFolder(f: { id: string; name: string; sortOrder: number }): Folder {
  return { id: f.id, name: f.name, sortOrder: f.sortOrder };
}

function toDate(iso: string | null): Date | null {
  return iso === null ? null : new Date(iso);
}

/** Chặn tạo album khi studio đã dùng hết số album trong tháng (giờ VN) của gói. */
async function assertAlbumQuota(tx: Prisma.TransactionClient, studioId: string, now: Date): Promise<void> {
  const studio = await tx.studio.findUniqueOrThrow({
    where: { id: studioId },
    select: { planExpiresAt: true, plan: { select: { albumsPerMonth: true } } },
  });
  const limit = albumsPerMonthLimit(studio, await findDefaultPlan(tx), now);
  if (limit === null) return;
  // Khoá hàng studio: hai request tạo album cùng lúc phải đếm lần lượt, không cùng lọt qua giới hạn.
  await tx.$queryRaw`SELECT id FROM studio WHERE id = ${studioId}::uuid FOR UPDATE`;
  const used = await tx.album.count({ where: { studioId, createdAt: { gte: startOfVnMonth(now) } } });
  if (used >= limit) {
    throw new ForbiddenException(`Gói hiện tại cho tạo tối đa ${limit} album mỗi tháng. Hãy nâng gói hoặc chờ sang tháng sau.`);
  }
}

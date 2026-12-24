import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Chooser as ChooserDto, PrintMark, PrintSelection, PublicAlbum } from '@trap-anh/shared';
import type { Album, Chooser, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { verifySecret } from '../auth/password.js';
import { latestExtraPhotoRequest, toExtraPhotoRequest } from '../albums/extra-photos.service.js';
import { countPicked, lockSelectionAlbum } from '../albums/selection-lock.js';
import { coverPosition, coverUrl, photoUrls } from '../albums/photo-urls.js';
import { hashDeviceToken, newDeviceToken } from './album-access.js';
import { PinThrottleService } from './pin-throttle.service.js';
import { toStudioProfile } from '../studio/studio-profile.js';
import { PublicAccessService, type PublicContext } from './public-access.service.js';
import { assertSelectionOpen, closedReason } from './selection-state.js';
import { AlbumEmailTransport } from '../album-email/album-email.transport.js';

const NAME_SUFFIX_ATTEMPTS = 20;

@Injectable()
export class PublicAlbumsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly access: PublicAccessService,
    private readonly throttle: PinThrottleService,
    private readonly email: AlbumEmailTransport,
  ) {}

  async view(ctx: PublicContext, now: Date): Promise<PublicAlbum> {
    const { album, chooser, viewOnly } = ctx;
    const [folders, photos, choosers, tagPresets, extraRequests] = await Promise.all([
      this.prisma.folder.findMany({ where: { albumId: album.id }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.photo.findMany({
        where: { albumId: album.id, kind: 'ORIGINAL' },
        orderBy: { fileName: 'asc' },
        include: {
          picks: { select: { chooserId: true } },
          _count: { select: { comments: true } },
          pairedBy: { select: { id: true, fileName: true, hasMobilePreview: true } },
        },
      }),
      viewOnly ? [] : this.prisma.chooser.findMany({ where: { albumId: album.id }, orderBy: { createdAt: 'asc' } }),
      viewOnly ? [] : this.prisma.tagPreset.findMany({ where: { studioId: album.studioId }, orderBy: { sortOrder: 'asc' } }),
      chooser ? this.prisma.extraPhotoRequest.findMany({ ...latestExtraPhotoRequest, where: { albumId: album.id } }) : [],
    ]);
    const reason = viewOnly ? 'view-only' : closedReason(album, now);
    const delivered = album.status === 'DELIVERED';

    return {
      title: album.title,
      ...(!viewOnly ? { viewOnlyToken: album.viewOnlyToken } : {}),
      welcomeMessage: album.welcomeMessage,
      studio: await toStudioProfile(this.storage, album.studio),
      status: album.status,
      quota: viewOnly ? null : album.quota,
      ...(!viewOnly ? { gatePhotoCount: album.gatePhotoCount, tablePhotoCount: album.tablePhotoCount } : {}),
      ...(chooser && extraRequests[0] ? { extraPhotoRequest: toExtraPhotoRequest(extraRequests[0]) } : {}),
      selectionDeadline: viewOnly ? null : album.selectionDeadline?.toISOString() ?? null,
      storageExpiresAt: album.storageExpiresAt?.toISOString() ?? null,
      allowDownload: !viewOnly && album.allowDownload,
      ...(!viewOnly && this.email.origin ? { emailNotificationsEnabled: true } : {}),
      coverUrl: await coverUrl(this.storage, album, photos[0]?.id ?? null),
      coverPosition: coverPosition(album),
      pickedCount: viewOnly ? 0 : photos.filter((p) => p.picks.length > 0).length,
      selectionOpen: reason === null,
      closedReason: reason,
      folders: folders.map((f) => ({ id: f.id, name: f.name, sortOrder: f.sortOrder })),
      photos: await Promise.all(
        photos.map(async (p) => ({
          id: p.id,
          folderId: p.folderId,
          fileName: p.fileName,
          width: p.width,
          height: p.height,
          takenAt: p.takenAt?.toISOString() ?? null,
          createdAt: p.createdAt.toISOString(),
          kind: p.kind,
          ...(await photoUrls(this.storage, album.id, p)),
          pickedBy: viewOnly ? [] : p.picks.map((x) => x.chooserId),
          ...(!viewOnly ? { gatePrint: p.gatePrint, tablePrint: p.tablePrint } : {}),
          commentCount: viewOnly ? 0 : p._count.comments,
          edited:
            delivered && p.pairedBy
              ? { fileName: p.pairedBy.fileName, ...(await photoUrls(this.storage, album.id, p.pairedBy)) }
              : null,
        })),
      ),
      tagPresets: tagPresets.map((t) => t.label),
      choosers: choosers.map(toChooserDto),
      me: chooser ? toChooserDto(chooser) : null,
    };
  }

  /**
   * Mở khoá album có PIN. Trả token truy cập để controller set cookie.
   * Bị khoá do sai nhiều lần thì ném 429 kèm số giây chờ.
   */
  async unlock(publicToken: string, pin: string, ip: string, now: Date): Promise<{ albumId: string; token: string } | null> {
    const album = await this.access.findAlbum(publicToken, now);
    if (!album.pinHash) return null;

    const waitSeconds = await this.throttle.lockedForSeconds(album.id, ip, now);
    if (waitSeconds > 0) throw tooManyAttempts(waitSeconds);

    if (!(await verifySecret(album.pinHash, pin))) {
      const lockedFor = await this.throttle.recordFailure(album.id, ip, now);
      if (lockedFor > 0) throw tooManyAttempts(lockedFor);
      throw new UnauthorizedException({ statusCode: 401, message: 'PIN không đúng', pinRequired: true });
    }
    await this.throttle.reset(album.id, ip);
    return { albumId: album.id, token: await this.access.issueAccessToken(album) };
  }

  /**
   * Khai tên người chọn. Thiết bị đã có người chọn thì chỉ đổi tên.
   * Trả deviceToken khi vừa tạo mới để controller set cookie.
   */
  async join(ctx: PublicContext, displayName?: string): Promise<{ chooser: ChooserDto; deviceToken: string | null }> {
    if (ctx.chooser) return { chooser: displayName === undefined ? toChooserDto(ctx.chooser) : await this.rename(ctx, displayName), deviceToken: null };
    if (displayName === undefined) assertSelectionOpen(ctx.album, new Date());

    const deviceToken = newDeviceToken();
    const chooser = await this.withUniqueName(displayName ?? `Khách ${randomUUID().slice(0, 8)}`, (name) =>
      this.prisma.chooser.create({
        data: { albumId: ctx.album.id, displayName: name, deviceTokenHash: hashDeviceToken(deviceToken) },
      }),
    );
    // Người đầu tiên vào chọn thì album chuyển sang "khách đang chọn" để studio thấy trên pipeline.
    await this.prisma.album.updateMany({ where: { id: ctx.album.id, status: 'SENT' }, data: { status: 'SELECTING' } });
    return { chooser: toChooserDto(chooser), deviceToken };
  }

  async rename(ctx: PublicContext, displayName: string): Promise<ChooserDto> {
    const me = this.access.requireChooser(ctx);
    if (me.displayName === displayName) return toChooserDto(me);
    const updated = await this.withUniqueName(displayName, (name) =>
      this.prisma.chooser.update({ where: { id: me.id }, data: { displayName: name } }),
    );
    return toChooserDto(updated);
  }

  async pick(ctx: PublicContext, photoId: string, now: Date): Promise<void> {
    const me = this.access.requireChooser(ctx);
    await this.prisma.$transaction(async (tx) => {
      // Khoá dòng album: các lượt chọn và lệnh chốt của cả nhà xếp hàng qua đây, nên hai người
      // cùng bấm ở slot cuối không thể cùng lọt quota.
      const album = await lockSelectionAlbum(tx, ctx.album.id);
      assertSelectionOpen(album, now);

      const photo = await tx.photo.findFirst({
        where: { id: photoId, albumId: album.id, kind: 'ORIGINAL' },
        select: { id: true },
      });
      if (!photo) throw new NotFoundException('Không tìm thấy ảnh');

      const existing = await tx.pick.findFirst({ where: { photoId, chooserId: me.id }, select: { photoId: true } });
      if (existing) return;
      // Cho chọn vượt quota để khách thoải mái cân nhắc; quota chỉ chặn ở bước chốt.
      await tx.pick.create({ data: { chooserId: me.id, photoId } });
    });
  }

  async unpick(ctx: PublicContext, photoId: string, now: Date): Promise<void> {
    const me = this.access.requireChooser(ctx);
    await this.prisma.$transaction(async (tx) => {
      const album = await lockSelectionAlbum(tx, ctx.album.id);
      assertSelectionOpen(album, now);
      await tx.pick.deleteMany({ where: { chooserId: me.id, photoId } });
    });
  }

  async markPrint(ctx: PublicContext, photoId: string, { kind, selected }: PrintMark, now: Date): Promise<void> {
    this.access.requireChooser(ctx);
    await this.prisma.$transaction(async (tx) => {
      const album = await lockSelectionAlbum(tx, ctx.album.id);
      assertSelectionOpen(album, now);
      const field = kind === 'gate' ? 'gatePrint' : 'tablePrint';
      const limit = kind === 'gate' ? album.gatePhotoCount : album.tablePhotoCount;
      const where = { albumId: album.id, kind: 'ORIGINAL' } as const;
      const photo = await tx.photo.findFirst({ where: { ...where, id: photoId }, select: { gatePrint: true, tablePrint: true } });
      if (!photo) throw new NotFoundException('Không tìm thấy ảnh');
      if (photo[field] === selected) return;
      if (selected && await tx.photo.count({ where: { ...where, [field]: true } }) >= limit) {
        throw new UnprocessableEntityException(`Chỉ được chọn tối đa ${limit} ${kind === 'gate' ? 'ảnh cổng' : 'ảnh để bàn'}.`);
      }
      const updated = await tx.photo.updateMany({ where: { ...where, id: photoId }, data: { [field]: selected } });
      if (updated.count === 0) throw new NotFoundException('Không tìm thấy ảnh');
    });
  }

  /** Chốt cho cả album. Gọi lại khi đã chốt thì trả kết quả cũ (idempotent). */
  async submit(ctx: PublicContext, now: Date, printSelection?: PrintSelection): Promise<{ submittedAt: string; pickedCount: number }> {
    this.access.requireChooser(ctx);
    return this.prisma.$transaction(async (tx) => {
      const album = await lockSelectionAlbum(tx, ctx.album.id);
      const count = await countPicked(tx, album.id);

      if (album.status === 'SUBMITTED') {
        const row = await tx.album.findUniqueOrThrow({ where: { id: album.id }, select: { submittedAt: true } });
        return { submittedAt: (row.submittedAt ?? now).toISOString(), pickedCount: count };
      }
      assertSelectionOpen(album, now);
      if (album.quota !== null && count > album.quota) {
        throw new UnprocessableEntityException(
          `Đã chọn ${count} ảnh, gói ${album.quota} ảnh. Bỏ bớt ${count - album.quota} ảnh để chốt.`,
        );
      }
      if (printSelection) await savePrintSelection(tx, album, printSelection);
      const printPhotos = { albumId: album.id, kind: 'ORIGINAL' } as const;
      const gateCount = await tx.photo.count({ where: { ...printPhotos, gatePrint: true } });
      const tableCount = await tx.photo.count({ where: { ...printPhotos, tablePrint: true } });
      assertPrintLimits(album, gateCount, tableCount);
      if (count === 0 && gateCount === 0 && tableCount === 0) {
        throw new UnprocessableEntityException('Chưa chọn ảnh nào để chốt');
      }

      await tx.album.update({
        where: { id: album.id },
        data: { status: 'SUBMITTED', submittedAt: now, lockedAt: now },
      });
      await tx.extraPhotoRequest.updateMany({
        where: { albumId: album.id, status: { in: ['PENDING', 'QUOTED'] } },
        data: { status: 'CANCELLED' },
      });
      await tx.studioNotification.create({
        data: { albumId: album.id, kind: 'SUBMITTED', occurredAt: now, pickedCount: count },
      });
      return { submittedAt: now.toISOString(), pickedCount: count };
    });
  }

  // Tên trùng trong album thì thêm hậu tố "(2)", "(3)"... thay vì bắt khách nghĩ tên khác.
  private async withUniqueName(base: string, write: (name: string) => Promise<Chooser>): Promise<Chooser> {
    for (let i = 1; i <= NAME_SUFFIX_ATTEMPTS; i++) {
      const name = i === 1 ? base : `${base} (${i})`;
      try {
        return await write(name);
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
      }
    }
    throw new ConflictException('Tên này đã có nhiều người dùng, vui lòng chọn tên khác');
  }
}

async function savePrintSelection(
  tx: Prisma.TransactionClient,
  album: Pick<Album, 'id' | 'gatePhotoCount' | 'tablePhotoCount'>,
  { gatePhotoIds, tablePhotoIds }: PrintSelection,
) {
  assertPrintLimits(album, gatePhotoIds.length, tablePhotoIds.length);
  await tx.photo.updateMany({
    where: { albumId: album.id, OR: [{ gatePrint: true }, { tablePrint: true }] },
    data: { gatePrint: false, tablePrint: false },
  });
  for (const [ids, data] of [[gatePhotoIds, { gatePrint: true }], [tablePhotoIds, { tablePrint: true }]] as const) {
    if (ids.length === 0) continue;
    const updated = await tx.photo.updateMany({
      where: { albumId: album.id, kind: 'ORIGINAL', id: { in: ids } },
      data,
    });
    if (updated.count !== ids.length) {
      throw new UnprocessableEntityException('Ảnh in phải thuộc album này.');
    }
  }
}

function assertPrintLimits(album: Pick<Album, 'gatePhotoCount' | 'tablePhotoCount'>, gateCount: number, tableCount: number) {
  if (gateCount > album.gatePhotoCount) {
    throw new UnprocessableEntityException(`Chỉ được chọn tối đa ${album.gatePhotoCount} ảnh cổng.`);
  }
  if (tableCount > album.tablePhotoCount) {
    throw new UnprocessableEntityException(`Chỉ được chọn tối đa ${album.tablePhotoCount} ảnh để bàn.`);
  }
}

function toChooserDto(c: Chooser): ChooserDto {
  return { id: c.id, displayName: c.displayName };
}

function tooManyAttempts(retryAfterSeconds: number): HttpException {
  return new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      message: `Nhập sai PIN quá nhiều lần. Thử lại sau ${Math.ceil(retryAfterSeconds / 60)} phút.`,
      retryAfterSeconds,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

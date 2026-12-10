import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Chooser as ChooserDto, PublicAlbum } from '@trap-anh/shared';
import type { Chooser } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { thumbKey } from '../storage/storage-keys.js';
import { StorageService } from '../storage/storage.service.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { verifySecret } from '../auth/password.js';
import { coverPosition, coverUrl, photoUrls } from '../albums/photo-urls.js';
import { hashDeviceToken, newDeviceToken } from './album-access.js';
import { PinThrottleService } from './pin-throttle.service.js';
import { toStudioProfile } from '../studio/studio-profile.js';
import { PublicAccessService, type PublicContext } from './public-access.service.js';
import { assertSelectionOpen, closedReason } from './selection-state.js';
import { AlbumEmailTransport } from '../album-email/album-email.transport.js';

const NAME_SUFFIX_ATTEMPTS = 20;

interface LockedAlbumRow {
  id: string;
  status: 'DRAFT' | 'SENT' | 'SELECTING' | 'SUBMITTED' | 'EDITING' | 'DELIVERED';
  quota: number | null;
  locked_at: Date | null;
  selection_deadline: Date | null;
}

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
    const { album, chooser } = ctx;
    const [folders, photos, choosers, tagPresets] = await Promise.all([
      this.prisma.folder.findMany({ where: { albumId: album.id }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.photo.findMany({
        where: { albumId: album.id, kind: 'ORIGINAL' },
        orderBy: { fileName: 'asc' },
        include: {
          picks: { select: { chooserId: true } },
          _count: { select: { comments: true } },
          pairedBy: { select: { id: true, fileName: true, proofReviewState: true, proofReviewNote: true } },
        },
      }),
      this.prisma.chooser.findMany({ where: { albumId: album.id }, orderBy: { createdAt: 'asc' } }),
      this.prisma.tagPreset.findMany({ where: { studioId: album.studioId }, orderBy: { sortOrder: 'asc' } }),
    ]);
    const reason = closedReason(album, now);
    const delivered = album.status === 'DELIVERED';
    const reviewing = album.status === 'EDITING' && album.proofReviewEnabled;

    return {
      title: album.title,
      studio: await toStudioProfile(this.storage, album.studio),
      status: album.status,
      quota: album.quota,
      selectionDeadline: album.selectionDeadline?.toISOString() ?? null,
      storageExpiresAt: album.storageExpiresAt?.toISOString() ?? null,
      allowDownload: album.allowDownload,
      ...(this.email.origin ? { emailNotificationsEnabled: true } : {}),
      coverUrl: await coverUrl(this.storage, album, photos[0]?.id ?? null),
      coverPosition: coverPosition(album),
      pickedCount: photos.filter((p) => p.picks.length > 0).length,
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
          kind: p.kind,
          ...(await photoUrls(this.storage, album.id, p.id)),
          pickedBy: p.picks.map((x) => x.chooserId),
          commentCount: p._count.comments,
          ...(reviewing && p.pairedBy?.proofReviewState ? {
            proofReview: {
              editedPhotoId: p.pairedBy.id,
              state: p.pairedBy.proofReviewState,
              note: p.pairedBy.proofReviewNote,
              previewUrl: await this.storage.presignGet(thumbKey(album.id, p.pairedBy.id, 1600)),
            },
          } : {}),
          edited:
            delivered && p.pairedBy
              ? { fileName: p.pairedBy.fileName, ...(await photoUrls(this.storage, album.id, p.pairedBy.id)) }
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
  async join(ctx: PublicContext, displayName: string): Promise<{ chooser: ChooserDto; deviceToken: string | null }> {
    if (ctx.chooser) return { chooser: await this.rename(ctx, displayName), deviceToken: null };

    const deviceToken = newDeviceToken();
    const chooser = await this.withUniqueName(displayName, (name) =>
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
      const album = await lockAlbum(tx, ctx.album.id);
      assertSelectionOpen(
        { status: album.status, lockedAt: album.locked_at, selectionDeadline: album.selection_deadline },
        now,
      );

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
      const album = await lockAlbum(tx, ctx.album.id);
      assertSelectionOpen(
        { status: album.status, lockedAt: album.locked_at, selectionDeadline: album.selection_deadline },
        now,
      );
      await tx.pick.deleteMany({ where: { chooserId: me.id, photoId } });
    });
  }

  /** Chốt cho cả album. Gọi lại khi đã chốt thì trả kết quả cũ (idempotent). */
  async submit(ctx: PublicContext, now: Date): Promise<{ submittedAt: string; pickedCount: number }> {
    this.access.requireChooser(ctx);
    return this.prisma.$transaction(async (tx) => {
      const album = await lockAlbum(tx, ctx.album.id);
      const count = await countPicked(tx, album.id);

      if (album.status === 'SUBMITTED') {
        const row = await tx.album.findUniqueOrThrow({ where: { id: album.id }, select: { submittedAt: true } });
        return { submittedAt: (row.submittedAt ?? now).toISOString(), pickedCount: count };
      }
      assertSelectionOpen(
        { status: album.status, lockedAt: album.locked_at, selectionDeadline: album.selection_deadline },
        now,
      );
      if (count === 0) throw new UnprocessableEntityException('Chưa chọn ảnh nào để chốt');
      if (album.quota !== null && count > album.quota) {
        throw new UnprocessableEntityException(
          `Đã chọn ${count} ảnh, gói ${album.quota} ảnh. Bỏ bớt ${count - album.quota} ảnh để chốt.`,
        );
      }

      await tx.album.update({
        where: { id: album.id },
        data: { status: 'SUBMITTED', submittedAt: now, lockedAt: now },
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

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

async function lockAlbum(tx: Tx, albumId: string): Promise<LockedAlbumRow> {
  const [row] = await tx.$queryRaw<LockedAlbumRow[]>`
    SELECT id, status::text AS status, quota, locked_at, selection_deadline
    FROM album WHERE id = ${albumId}::uuid FOR UPDATE`;
  if (!row) throw new NotFoundException('Không tìm thấy album');
  return row;
}

/** Số ảnh khác nhau mà ít nhất một người trong album đã chọn. */
async function countPicked(tx: Tx, albumId: string): Promise<number> {
  const [row] = await tx.$queryRaw<{ count: number }[]>`
    SELECT count(DISTINCT p.photo_id)::int AS count
    FROM pick p JOIN chooser c ON c.id = p.chooser_id
    WHERE c.album_id = ${albumId}::uuid`;
  return row?.count ?? 0;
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

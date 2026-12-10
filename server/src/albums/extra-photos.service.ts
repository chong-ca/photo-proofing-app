import { ConflictException, GoneException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  MAX_ALBUM_PHOTO_QUOTA,
  type ExtraPhotoDecision,
  type ExtraPhotoRequest,
} from '@trap-anh/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertSelectionOpen } from '../public/selection-state.js';
import { countPicked, lockSelectionAlbum } from './selection-lock.js';

const activeStatuses = ['PENDING', 'QUOTED'] as const;

export const latestExtraPhotoRequest = {
  select: { id: true, status: true, quantity: true, amount: true },
  orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  take: 1,
} satisfies Prisma.Album$extraPhotoRequestsArgs;

@Injectable()
export class ExtraPhotosService {
  constructor(private readonly prisma: PrismaService) {}

  request(albumId: string, now: Date): Promise<ExtraPhotoRequest> {
    return this.prisma.$transaction(async (tx) => {
      const album = await lockSelectionAlbum(tx, albumId);
      assertAlbumAcceptsRequest(album, now);
      if (album.quota === null) throw new UnprocessableEntityException('Album này không giới hạn số ảnh chọn');
      const picked = await countPicked(tx, album.id);
      const quantity = picked - album.quota;
      if (quantity <= 0) throw new UnprocessableEntityException('Bạn chưa chọn vượt số ảnh trong gói');
      if (picked > MAX_ALBUM_PHOTO_QUOTA) {
        throw new UnprocessableEntityException(`Album chỉ hỗ trợ tối đa ${MAX_ALBUM_PHOTO_QUOTA} ảnh được chọn`);
      }

      const active = await tx.extraPhotoRequest.findFirst({
        where: { albumId, status: { in: [...activeStatuses] } },
      });
      if (active) return toRequest(active);

      const request = await tx.extraPhotoRequest.create({
        data: { albumId, quantity, baseQuota: album.quota },
      });
      await tx.studioNotification.create({
        data: { albumId, kind: 'EXTRA_PHOTOS', occurredAt: now, pickedCount: quantity },
      });
      return toRequest(request);
    });
  }

  decide(
    studioId: string,
    albumId: string,
    requestId: string,
    decision: ExtraPhotoDecision,
    now: Date,
  ): Promise<{ request: ExtraPhotoRequest; quota: number | null }> {
    return this.prisma.$transaction(async (tx) => {
      const album = await lockSelectionAlbum(tx, albumId, studioId);
      const request = await tx.extraPhotoRequest.findFirst({ where: { id: requestId, albumId } });
      if (!request) throw new NotFoundException('Không tìm thấy yêu cầu mua thêm ảnh');

      if (decision.action === 'approve' && (request.status === 'QUOTED' || request.status === 'APPROVED') &&
          request.amount !== decision.amount) {
        throw new ConflictException('Báo giá đã thay đổi. Kiểm tra lại trước khi xác nhận.');
      }
      if ((decision.action === 'approve' && request.status === 'APPROVED') ||
          (decision.action === 'decline' && request.status === 'DECLINED')) {
        return { request: toRequest(request), quota: album.quota };
      }
      if (request.status !== 'PENDING' && request.status !== 'QUOTED') {
        throw new ConflictException('Yêu cầu này đã kết thúc');
      }
      if (decision.action === 'decline') {
        const saved = await tx.extraPhotoRequest.update({ where: { id: request.id }, data: { status: 'DECLINED' } });
        return { request: toRequest(saved), quota: album.quota };
      }

      assertAlbumAcceptsRequest(album, now);
      if (album.quota !== request.baseQuota) {
        throw new ConflictException('Số ảnh trong gói đã thay đổi. Hãy từ chối yêu cầu này để khách gửi lại nếu cần.');
      }

      if (decision.action === 'quote') {
        const saved = await tx.extraPhotoRequest.update({
          where: { id: request.id },
          data: { status: 'QUOTED', amount: decision.amount },
        });
        return { request: toRequest(saved), quota: album.quota };
      }
      if (request.status !== 'QUOTED') throw new ConflictException('Cần gửi báo giá trước khi xác nhận');

      const quota = request.baseQuota + request.quantity;
      const saved = await tx.extraPhotoRequest.update({ where: { id: request.id }, data: { status: 'APPROVED' } });
      await tx.album.update({ where: { id: album.id }, data: { quota } });
      return { request: toRequest(saved), quota };
    });
  }
}

function assertAlbumAcceptsRequest(album: Awaited<ReturnType<typeof lockSelectionAlbum>>, now: Date): void {
  if (album.filesPurgeStartedAt || (album.storageExpiresAt && now >= album.storageExpiresAt)) {
    throw new GoneException('Album đã hết hạn lưu trữ');
  }
  assertSelectionOpen(album, now);
}

function toRequest({ id, status, quantity, amount }: ExtraPhotoRequest): ExtraPhotoRequest {
  return { id, status, quantity, amount };
}

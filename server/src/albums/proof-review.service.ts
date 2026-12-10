import { ConflictException, GoneException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { ProofReviewDecision, SendProofReview } from '@trap-anh/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const pairedEdits = { kind: 'EDITED', pairedPhotoId: { not: null } } satisfies Prisma.PhotoWhereInput;

@Injectable()
export class ProofReviewService {
  constructor(private readonly prisma: PrismaService) {}

  async configure(studioId: string, albumId: string, enabled: boolean): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const album = await lockReviewAlbum(tx, albumId, studioId);
      if (album.proofReviewEnabled === enabled) return;
      if (album.proofReviewStartedAt || album.status === 'DELIVERED') {
        throw new ConflictException('Không thể đổi chế độ duyệt sau khi đã gửi duyệt hoặc bàn giao');
      }
      await tx.album.update({ where: { id: album.id }, data: { proofReviewEnabled: enabled } });
    });
  }

  async send(studioId: string, albumId: string, input: SendProofReview): Promise<void> {
    const ids = [...new Set(input.editedPhotoIds)];
    await this.prisma.$transaction(async (tx) => {
      const album = await lockReviewAlbum(tx, albumId, studioId);
      assertReviewOpen(album);
      const edits = await tx.photo.findMany({
        where: { ...pairedEdits, albumId, id: { in: ids } },
        select: { id: true, proofReviewState: true },
      });
      if (edits.length !== ids.length || edits.some((edit) => edit.proofReviewState === 'CHANGES_REQUESTED')) {
        throw new ConflictException('Bản chỉnh đã thay đổi. Hãy kiểm tra ảnh trước khi gửi duyệt lại.');
      }
      await tx.photo.updateMany({
        where: { albumId, id: { in: ids }, proofReviewState: null },
        data: { proofReviewState: 'PENDING' },
      });
      if (!album.proofReviewStartedAt) {
        await tx.album.update({ where: { id: albumId }, data: { proofReviewStartedAt: new Date() } });
      }
    });
  }

  async decide(albumId: string, editedPhotoId: string, decision: ProofReviewDecision): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const album = await lockReviewAlbum(tx, albumId);
      assertReviewOpen(album);
      const edit = await tx.photo.findFirst({
        where: { ...pairedEdits, albumId, id: editedPhotoId },
        select: { id: true, proofReviewState: true, proofReviewNote: true },
      });
      if (!edit?.proofReviewState) {
        throw new NotFoundException('Bản chỉnh này chưa gửi duyệt hoặc đã được thay thế');
      }
      const note = decision.state === 'CHANGES_REQUESTED' ? decision.note : null;
      if (edit.proofReviewState === decision.state && edit.proofReviewNote === note) return;
      if (edit.proofReviewState !== 'PENDING') {
        throw new ConflictException('Bản chỉnh này đã có phản hồi. Hãy tải lại album để xem.');
      }
      await tx.photo.update({
        where: { id: edit.id },
        data: { proofReviewState: decision.state, proofReviewNote: note },
      });
    });
  }
}

async function lockReviewAlbum(tx: Prisma.TransactionClient, id: string, studioId?: string) {
  await tx.$queryRaw`
    SELECT id FROM album
    WHERE id = ${id}::uuid AND (${studioId ?? null}::uuid IS NULL OR studio_id = ${studioId ?? null}::uuid)
    FOR UPDATE`;
  const album = await tx.album.findFirst({
    where: { id, ...(studioId ? { studioId } : {}) },
    select: {
      id: true, status: true, filesPurgeStartedAt: true, storageExpiresAt: true,
      proofReviewEnabled: true, proofReviewStartedAt: true,
    },
  });
  if (!album) throw new NotFoundException('Không tìm thấy album');
  return album;
}

function assertReviewOpen(album: Awaited<ReturnType<typeof lockReviewAlbum>>): void {
  if (album.filesPurgeStartedAt || (album.storageExpiresAt && album.storageExpiresAt <= new Date())) {
    throw new GoneException('Album đã hết hạn lưu trữ');
  }
  if (!album.proofReviewEnabled) throw new UnprocessableEntityException('Album chưa bật chế độ duyệt bản chỉnh');
  if (album.status !== 'EDITING') throw new ConflictException('Album không ở khâu duyệt bản chỉnh');
}

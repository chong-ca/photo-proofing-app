import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import type { Comment, StudioComment, studioCommentRequestSchema } from '@trap-anh/shared';
import { enqueueAlbumEmail } from '../album-email/album-email-events.js';
import { AlbumEmailTransport } from '../album-email/album-email.transport.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { commentInclude, toCommentDto } from '../public/comments.service.js';

type CreateInput = z.output<typeof studioCommentRequestSchema>;

/**
 * Góp ý nhìn từ phía studio: đọc toàn bộ góp ý của album (cho màn chi tiết và file CSV)
 * và trả lời khách. Studio trả lời được ở mọi trạng thái, kể cả khi khách đã chốt.
 */
@Injectable()
export class StudioCommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: AlbumEmailTransport,
  ) {}

  async list(studioId: string, albumId: string): Promise<StudioComment[]> {
    await this.requireAlbum(studioId, albumId);
    const rows = await this.prisma.comment.findMany({
      where: { photo: { albumId, kind: 'ORIGINAL' } },
      orderBy: { createdAt: 'asc' },
      include: commentInclude,
    });
    return rows.map((row) => ({ ...toCommentDto(row, row.userId !== null), resolved: row.resolved }));
  }

  async setResolution(studioId: string, albumId: string, commentId: string, resolved: boolean): Promise<void> {
    const result = await this.prisma.comment.updateMany({
      where: {
        id: commentId,
        chooserId: { not: null },
        photo: { albumId, kind: 'ORIGINAL', album: { studioId } },
      },
      data: { resolved },
    });
    if (result.count === 0) throw new NotFoundException('Không tìm thấy góp ý của khách');
  }

  async create(studioId: string, userId: string, albumId: string, photoId: string, input: CreateInput): Promise<Comment> {
    const album = await this.requireAlbum(studioId, albumId);
    const photo = await this.prisma.photo.findFirst({ where: { id: photoId, albumId, kind: 'ORIGINAL' }, select: { id: true } });
    if (!photo) throw new NotFoundException('Không tìm thấy ảnh');
    const row = await this.prisma.$transaction(async (tx) => {
      const parent = input.replyToId ? await tx.comment.findFirst({
        where: { id: input.replyToId, photoId, chooserId: { not: null } },
        select: { id: true, chooserId: true },
      }) : null;
      if (input.replyToId && !parent?.chooserId) throw new NotFoundException('Không tìm thấy góp ý của khách trên ảnh này');
      const comment = await tx.comment.create({
        data: {
          photoId,
          userId,
          body: input.body ?? null,
          tags: input.tags,
          ...(input.drawing ? { drawing: input.drawing } : {}),
          ...(parent ? { replyToId: parent.id } : {}),
        },
        include: commentInclude,
      });
      const now = new Date();
      if (this.email.origin && parent?.chooserId && !album.filesPurgeStartedAt &&
        (!album.storageExpiresAt || album.storageExpiresAt > now)) {
        await enqueueAlbumEmail(tx, album, { kind: 'REPLY', replyId: comment.id, chooserId: parent.chooserId }, now);
      }
      return comment;
    });
    return toCommentDto(row, true);
  }

  /** Xoá được góp ý của studio (mọi tài khoản trong studio quyền như nhau); góp ý của khách thì không. */
  async remove(studioId: string, albumId: string, commentId: string): Promise<void> {
    await this.requireAlbum(studioId, albumId);
    const comment = await this.prisma.comment.findFirst({ where: { id: commentId, photo: { albumId } } });
    if (!comment) throw new NotFoundException('Không tìm thấy góp ý');
    if (comment.userId === null) throw new ForbiddenException('Không xoá được góp ý của khách');
    await this.prisma.comment.delete({ where: { id: comment.id } });
  }

  private async requireAlbum(studioId: string, albumId: string) {
    const album = await this.prisma.album.findFirst({
      where: { id: albumId, studioId },
      select: { id: true, title: true, storageExpiresAt: true, filesPurgeStartedAt: true },
    });
    if (!album) throw new NotFoundException('Không tìm thấy album');
    return album;
  }
}

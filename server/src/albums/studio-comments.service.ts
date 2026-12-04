import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import type { Comment, createCommentRequestSchema } from '@proofing/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { commentInclude, toCommentDto } from '../public/comments.service.js';

type CreateInput = z.output<typeof createCommentRequestSchema>;

/**
 * Góp ý nhìn từ phía studio: đọc toàn bộ góp ý của album (cho màn chi tiết và file CSV)
 * và trả lời khách. Studio trả lời được ở mọi trạng thái, kể cả khi khách đã chốt.
 */
@Injectable()
export class StudioCommentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(studioId: string, albumId: string): Promise<Comment[]> {
    await this.requireAlbum(studioId, albumId);
    const rows = await this.prisma.comment.findMany({
      where: { photo: { albumId, kind: 'ORIGINAL' } },
      orderBy: { createdAt: 'asc' },
      include: commentInclude,
    });
    return rows.map((r) => toCommentDto(r, r.userId !== null));
  }

  async create(studioId: string, userId: string, albumId: string, photoId: string, input: CreateInput): Promise<Comment> {
    await this.requireAlbum(studioId, albumId);
    const photo = await this.prisma.photo.findFirst({ where: { id: photoId, albumId, kind: 'ORIGINAL' }, select: { id: true } });
    if (!photo) throw new NotFoundException('Không tìm thấy ảnh');
    const row = await this.prisma.comment.create({
      data: {
        photoId,
        userId,
        body: input.body ?? null,
        tags: input.tags,
        ...(input.drawing ? { drawing: input.drawing } : {}),
      },
      include: commentInclude,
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

  private async requireAlbum(studioId: string, albumId: string): Promise<void> {
    const album = await this.prisma.album.findFirst({ where: { id: albumId, studioId }, select: { id: true } });
    if (!album) throw new NotFoundException('Không tìm thấy album');
  }
}

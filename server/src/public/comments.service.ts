import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import { drawingSchema, type Comment as CommentDto, type createCommentRequestSchema } from '@trap-anh/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PublicAccessService, type PublicContext } from './public-access.service.js';
import { assertSelectionOpen } from './selection-state.js';

type CreateInput = z.output<typeof createCommentRequestSchema>;

export const commentInclude = {
  chooser: { select: { id: true, displayName: true } },
  user: { select: { id: true, studio: { select: { name: true } } } },
} satisfies Prisma.CommentInclude;
export type CommentRow = Prisma.CommentGetPayload<{ include: typeof commentInclude }>;

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PublicAccessService,
  ) {}

  async list(ctx: PublicContext, photoId: string): Promise<CommentDto[]> {
    await this.requirePhoto(ctx.album.id, photoId);
    const rows = await this.prisma.comment.findMany({
      where: { photoId },
      orderBy: { createdAt: 'asc' },
      include: commentInclude,
    });
    return rows.map((r) => toCommentDto(r, isMine(r, ctx.chooser?.id ?? null)));
  }

  async create(ctx: PublicContext, photoId: string, input: CreateInput, now: Date): Promise<CommentDto> {
    const me = this.access.requireChooser(ctx);
    assertSelectionOpen(ctx.album, now);
    await this.requirePhoto(ctx.album.id, photoId);
    const row = await this.prisma.$transaction(async (tx) => {
      const comment = await tx.comment.create({
        data: {
          photoId,
          chooserId: me.id,
          body: input.body ?? null,
          tags: input.tags,
          ...(input.drawing ? { drawing: input.drawing } : {}),
        },
        include: commentInclude,
      });
      const groupKey = ctx.album.id;
      await tx.studioNotification.upsert({
        where: { groupKey },
        create: { albumId: ctx.album.id, groupKey, kind: 'COMMENT', occurredAt: comment.createdAt, photoId },
        update: { revision: { increment: 1 }, occurredAt: comment.createdAt, photoId },
      });
      return comment;
    });
    return toCommentDto(row, true);
  }

  async remove(ctx: PublicContext, commentId: string, now: Date): Promise<void> {
    const me = this.access.requireChooser(ctx);
    assertSelectionOpen(ctx.album, now);
    const comment = await this.prisma.comment.findFirst({
      where: { id: commentId, photo: { albumId: ctx.album.id } },
    });
    if (!comment) throw new NotFoundException('Không tìm thấy góp ý');
    if (comment.chooserId !== me.id) throw new ForbiddenException('Chỉ xoá được góp ý của chính mình');
    await this.prisma.comment.delete({ where: { id: comment.id } });
  }

  private async requirePhoto(albumId: string, photoId: string): Promise<void> {
    // Chỉ ảnh gốc nhận góp ý; bản chỉnh sửa là kết quả giao, không phải ảnh để chọn.
    const photo = await this.prisma.photo.findFirst({ where: { id: photoId, albumId, kind: 'ORIGINAL' }, select: { id: true } });
    if (!photo) throw new NotFoundException('Không tìm thấy ảnh');
  }
}

function isMine(r: CommentRow, myChooserId: string | null): boolean {
  return myChooserId !== null && r.chooserId === myChooserId;
}

export function toCommentDto(r: CommentRow, mine: boolean): CommentDto {
  const author = r.chooser
    ? { kind: 'chooser' as const, id: r.chooser.id, name: r.chooser.displayName }
    : { kind: 'studio' as const, id: r.user?.id ?? '', name: r.user?.studio.name ?? 'Studio' };
  // drawing lưu dạng JSON tự do; parse lại để dữ liệu hỏng trong DB không lọt ra client.
  const drawing = r.drawing === null ? null : drawingSchema.safeParse(r.drawing);
  return {
    id: r.id,
    photoId: r.photoId,
    author,
    body: r.body,
    tags: r.tags,
    drawing: drawing?.success ? drawing.data : null,
    createdAt: r.createdAt.toISOString(),
    mine,
    ...(r.replyToId ? { replyToId: r.replyToId } : {}),
  };
}

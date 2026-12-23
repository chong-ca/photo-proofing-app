import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import {
  albumStatusSchema,
  createAlbumRequestSchema,
  studioCommentRequestSchema,
  createFolderRequestSchema,
  extraPhotoDecisionSchema,
  type ExtraPhotoDecision,
  finalizeUploadRequestSchema,
  presignUploadRequestSchema,
  selectAlbumCoverSchema,
  updateAlbumRequestSchema,
  updateCommentResolutionSchema,
  type AlbumCover,
  type SelectAlbumCover,
  type AlbumDetail,
  type AlbumSummary,
  type Comment,
  type StudioComment,
  type UpdateCommentResolution,
  type Folder,
  type NextAlbumCode,
  type Photo,
  type PresignUploadResponse,
  type SessionUser,
} from '@trap-anh/shared';
import { RateLimit, RateLimitGuard, MINUTE } from '../common/rate-limit.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard } from '../auth/session.guard.js';
import { AlbumsService } from './albums.service.js';
import { ExtraPhotosService } from './extra-photos.service.js';
import { StudioCommentsService } from './studio-comments.service.js';

const uuid = new ZodValidationPipe(z.uuid('Id không hợp lệ'));
const statusFilter = new ZodValidationPipe(albumStatusSchema.optional());

@Controller('albums')
@UseGuards(SessionGuard)
export class AlbumsController {
  constructor(
    private readonly albums: AlbumsService,
    private readonly extraPhotos: ExtraPhotosService,
    private readonly comments: StudioCommentsService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: SessionUser,
    @Query('status', statusFilter) status: z.infer<typeof albumStatusSchema> | undefined,
  ): Promise<AlbumSummary[]> {
    return this.albums.list(user.studio.id, status);
  }

  // Khai báo trước ':albumId' để "next-code" không bị hiểu là id album.
  @Get('next-code')
  async nextCode(@CurrentUser() user: SessionUser): Promise<NextAlbumCode> {
    return this.albums.nextCode(user.studio.id, new Date());
  }

  @Post()
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createAlbumRequestSchema)) body: z.output<typeof createAlbumRequestSchema>,
  ): Promise<AlbumDetail> {
    return this.albums.create(user.studio.id, body, new Date());
  }

  @Get(':albumId')
  get(@CurrentUser() user: SessionUser, @Param('albumId', uuid) albumId: string): Promise<AlbumDetail> {
    return this.albums.get(user.studio.id, albumId);
  }

  @Patch(':albumId')
  update(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Body(new ZodValidationPipe(updateAlbumRequestSchema)) body: z.output<typeof updateAlbumRequestSchema>,
  ): Promise<AlbumDetail> {
    return this.albums.update(user.studio.id, albumId, body);
  }

  @Patch(':albumId/extra-photo-requests/:requestId')
  decideExtraPhotos(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Param('requestId', uuid) requestId: string,
    @Body(new ZodValidationPipe(extraPhotoDecisionSchema)) decision: ExtraPhotoDecision,
  ) {
    return this.extraPhotos.decide(user.studio.id, albumId, requestId, decision, new Date());
  }

  @Patch(':albumId/cover')
  selectCover(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Body(new ZodValidationPipe(selectAlbumCoverSchema)) body: SelectAlbumCover,
  ): Promise<AlbumCover> {
    return this.albums.selectCover(user.studio.id, albumId, body);
  }

  @Delete(':albumId')
  @HttpCode(204)
  remove(@CurrentUser() user: SessionUser, @Param('albumId', uuid) albumId: string): Promise<void> {
    return this.albums.remove(user.studio.id, albumId);
  }

  @Post(':albumId/send')
  @HttpCode(200)
  send(@CurrentUser() user: SessionUser, @Param('albumId', uuid) albumId: string): Promise<AlbumDetail> {
    return this.albums.send(user.studio.id, albumId);
  }

  @Post(':albumId/lock')
  @HttpCode(200)
  lock(@CurrentUser() user: SessionUser, @Param('albumId', uuid) albumId: string): Promise<AlbumDetail> {
    return this.albums.lock(user.studio.id, albumId);
  }

  @Post(':albumId/unlock')
  @HttpCode(200)
  unlock(@CurrentUser() user: SessionUser, @Param('albumId', uuid) albumId: string): Promise<AlbumDetail> {
    return this.albums.unlock(user.studio.id, albumId);
  }

  @Post(':albumId/start-editing')
  @HttpCode(200)
  startEditing(@CurrentUser() user: SessionUser, @Param('albumId', uuid) albumId: string): Promise<AlbumDetail> {
    return this.albums.startEditing(user.studio.id, albumId);
  }

  @Post(':albumId/deliver')
  @HttpCode(200)
  deliver(@CurrentUser() user: SessionUser, @Param('albumId', uuid) albumId: string): Promise<AlbumDetail> {
    return this.albums.deliver(user.studio.id, albumId);
  }

  @Get(':albumId/comments')
  listComments(@CurrentUser() user: SessionUser, @Param('albumId', uuid) albumId: string): Promise<StudioComment[]> {
    return this.comments.list(user.studio.id, albumId);
  }

  @Post(':albumId/photos/:photoId/comments')
  createComment(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Param('photoId', uuid) photoId: string,
    @Body(new ZodValidationPipe(studioCommentRequestSchema)) body: z.output<typeof studioCommentRequestSchema>,
  ): Promise<Comment> {
    return this.comments.create(user.studio.id, user.id, albumId, photoId, body);
  }

  @Patch(':albumId/comments/:commentId/resolution')
  @HttpCode(204)
  setCommentResolution(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Param('commentId', uuid) commentId: string,
    @Body(new ZodValidationPipe(updateCommentResolutionSchema)) body: UpdateCommentResolution,
  ): Promise<void> {
    return this.comments.setResolution(user.studio.id, albumId, commentId, body.resolved);
  }

  @Delete(':albumId/comments/:commentId')
  @HttpCode(204)
  removeComment(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Param('commentId', uuid) commentId: string,
  ): Promise<void> {
    return this.comments.remove(user.studio.id, albumId, commentId);
  }

  @Post(':albumId/folders')
  createFolder(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Body(new ZodValidationPipe(createFolderRequestSchema)) body: z.output<typeof createFolderRequestSchema>,
  ): Promise<Folder> {
    return this.albums.createFolder(user.studio.id, albumId, body.name);
  }

  @Post(':albumId/uploads')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'studio-presign', max: 120, windowMs: MINUTE, by: 'studio' })
  @HttpCode(200)
  presign(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Body(new ZodValidationPipe(presignUploadRequestSchema)) body: z.output<typeof presignUploadRequestSchema>,
  ): Promise<PresignUploadResponse> {
    return this.albums.presignUploads(user.studio.id, albumId, body);
  }

  // 201 khi vừa tạo, 200 khi client gọi lại cùng key (idempotent).
  @Post(':albumId/photos')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'studio-finalize', max: 1200, windowMs: MINUTE, by: 'studio' })
  async finalize(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Body(new ZodValidationPipe(finalizeUploadRequestSchema)) body: z.output<typeof finalizeUploadRequestSchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Photo> {
    const { created, photo } = await this.albums.finalizeUpload(user.studio.id, albumId, body);
    res.status(created ? 201 : 200);
    return photo;
  }

  @Delete(':albumId/photos/:photoId')
  @HttpCode(204)
  removePhoto(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Param('photoId', uuid) photoId: string,
  ): Promise<void> {
    return this.albums.removePhoto(user.studio.id, albumId, photoId);
  }
}

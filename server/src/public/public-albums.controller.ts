import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Patch, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  albumEmailSignupSchema,
  createCommentRequestSchema,
  downloadQuerySchema,
  type ExtraPhotoRequest,
  joinRequestSchema,
  printMarkSchema,
  submitRequestSchema,
  unlockRequestSchema,
  type Chooser,
  type Comment,
  type PublicAlbum,
} from '@trap-anh/shared';
import { AlbumEmailSubscriptionsService } from '../album-email/album-email-subscriptions.service.js';
import { ExtraPhotosService } from '../albums/extra-photos.service.js';
import { RateLimit, RateLimitGuard, MINUTE } from '../common/rate-limit.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  ACCESS_TTL_SECONDS,
  accessCookieName,
  CHOOSER_TTL_SECONDS,
  chooserCookieName,
  publicCookieOptions,
} from './album-access.js';
import { AlbumShareService } from './album-share.service.js';
import { CommentsService } from './comments.service.js';
import { DownloadService } from './download.service.js';
import { PublicAccessService, type PublicContext } from './public-access.service.js';
import { PublicAlbumsService } from './public-albums.service.js';

const uuid = new ZodValidationPipe(z.uuid('Id không hợp lệ'));

// Không cần đăng nhập: quyền vào album đến từ link (publicToken), PIN nếu có, và cookie người chọn.
@Controller('public/a/:token')
export class PublicAlbumsController {
  constructor(
    private readonly access: PublicAccessService,
    private readonly albums: PublicAlbumsService,
    private readonly comments: CommentsService,
    private readonly downloads: DownloadService,
    private readonly extraPhotos: ExtraPhotosService,
    private readonly emailSubscriptions: AlbumEmailSubscriptionsService,
    private readonly share: AlbumShareService,
  ) {}

  @Get()
  async view(@Param('token') token: string, @Req() req: Request): Promise<PublicAlbum> {
    const now = new Date();
    return this.albums.view(await this.access.resolve(token, req.headers.cookie, now), now);
  }

  /** Ảnh xem trước của link. Không kiểm tra PIN vì album có PIN chỉ trả logo studio. */
  @Get('share.jpg')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'share-image', max: 300, windowMs: 15 * MINUTE })
  async shareImage(@Param('token') token: string, @Res() res: Response): Promise<void> {
    const image = await this.share.image(token, new Date());
    // Studio có thể đặt PIN sau khi gửi link, nên không cho giữ ảnh bìa lâu.
    res.set('Cache-Control', 'public, max-age=3600').type('jpeg').send(image);
  }

  @Post('unlock')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'guest-unlock', max: 60, windowMs: 15 * MINUTE })
  @HttpCode(204)
  async unlock(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(unlockRequestSchema)) body: z.output<typeof unlockRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const granted = await this.albums.unlock(token, body.pin, clientIp(req), new Date());
    if (granted) {
      res.cookie(
        accessCookieName(granted.albumId),
        granted.token,
        publicCookieOptions(this.access.secureCookies, ACCESS_TTL_SECONDS),
      );
    }
  }

  @Post('email-subscription')
  @HttpCode(202)
  async subscribeToEmail(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(albumEmailSignupSchema)) body: { email: string },
    @Req() req: Request,
  ): Promise<void> {
    const now = new Date();
    const ctx = await this.proofingContext(token, req, now);
    const chooser = this.access.requireChooser(ctx);
    await this.emailSubscriptions.signup(ctx.album.id, chooser.id, body.email, clientIp(req), now);
  }

  @Post('choosers')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'guest-join', max: 60, windowMs: 15 * MINUTE })
  async join(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(joinRequestSchema.partial())) body: Partial<z.output<typeof joinRequestSchema>>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Chooser> {
    const ctx = await this.proofingContext(token, req, new Date());
    const { chooser, deviceToken } = await this.albums.join(ctx, body.displayName);
    if (deviceToken) {
      res.cookie(
        chooserCookieName(ctx.album.id),
        deviceToken,
        publicCookieOptions(this.access.secureCookies, CHOOSER_TTL_SECONDS),
      );
      res.status(201);
    } else {
      res.status(200);
    }
    return chooser;
  }

  @Patch('choosers/me')
  async rename(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(joinRequestSchema)) body: z.output<typeof joinRequestSchema>,
    @Req() req: Request,
  ): Promise<Chooser> {
    return this.albums.rename(await this.proofingContext(token, req, new Date()), body.displayName);
  }

  @Put('picks/:photoId')
  @HttpCode(204)
  async pick(@Param('token') token: string, @Param('photoId', uuid) photoId: string, @Req() req: Request): Promise<void> {
    const now = new Date();
    await this.albums.pick(await this.proofingContext(token, req, now), photoId, now);
  }

  @Delete('picks/:photoId')
  @HttpCode(204)
  async unpick(@Param('token') token: string, @Param('photoId', uuid) photoId: string, @Req() req: Request): Promise<void> {
    const now = new Date();
    await this.albums.unpick(await this.proofingContext(token, req, now), photoId, now);
  }

  @Put('photos/:photoId/print-pick')
  @HttpCode(204)
  async markPrint(
    @Param('token') token: string,
    @Param('photoId', uuid) photoId: string,
    @Body(new ZodValidationPipe(printMarkSchema)) body: z.output<typeof printMarkSchema>,
    @Req() req: Request,
  ): Promise<void> {
    const now = new Date();
    await this.albums.markPrint(await this.proofingContext(token, req, now), photoId, body, now);
  }

  @Post('extra-photo-request')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'guest-extra', max: 30, windowMs: 15 * MINUTE })
  @HttpCode(200)
  async requestExtraPhotos(@Param('token') token: string, @Req() req: Request): Promise<ExtraPhotoRequest> {
    const now = new Date();
    const ctx = await this.proofingContext(token, req, now);
    this.access.requireChooser(ctx);
    return this.extraPhotos.request(ctx.album.id, now);
  }

  @Post('submit')
  @HttpCode(200)
  async submit(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(submitRequestSchema)) body: z.output<typeof submitRequestSchema>,
    @Req() req: Request,
  ): Promise<{ submittedAt: string; pickedCount: number }> {
    const now = new Date();
    return this.albums.submit(await this.proofingContext(token, req, now), now, body.printSelection);
  }

  @Get('photos/:photoId/comments')
  async listComments(
    @Param('token') token: string,
    @Param('photoId', uuid) photoId: string,
    @Req() req: Request,
  ): Promise<Comment[]> {
    return this.comments.list(await this.proofingContext(token, req, new Date()), photoId);
  }

  @Post('photos/:photoId/comments')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'guest-comment', max: 60, windowMs: 1 * MINUTE })
  async createComment(
    @Param('token') token: string,
    @Param('photoId', uuid) photoId: string,
    @Body(new ZodValidationPipe(createCommentRequestSchema)) body: z.output<typeof createCommentRequestSchema>,
    @Req() req: Request,
  ): Promise<Comment> {
    const now = new Date();
    return this.comments.create(await this.proofingContext(token, req, now), photoId, body, now);
  }

  @Delete('comments/:commentId')
  @HttpCode(204)
  async removeComment(
    @Param('token') token: string,
    @Param('commentId', uuid) commentId: string,
    @Req() req: Request,
  ): Promise<void> {
    const now = new Date();
    await this.comments.remove(await this.proofingContext(token, req, now), commentId, now);
  }

  @Get('download')
  async download(
    @Param('token') token: string,
    @Query(new ZodValidationPipe(downloadQuerySchema)) query: z.output<typeof downloadQuerySchema>,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const plan = await this.downloads.plan(await this.proofingContext(token, req, new Date()), query.scope, query.size);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${plan.fileName}"; filename*=UTF-8''${encodeURIComponent(plan.fileName)}`,
    );
    await this.downloads.stream(plan, res);
  }

  @Get('photos/:photoId/download')
  async downloadPhoto(
    @Param('token') token: string,
    @Param('photoId', uuid) photoId: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.downloads.photoFile(await this.proofingContext(token, req, new Date()), photoId);
    // URL kho trong Location là quyền tải tạm thời: trình duyệt và proxy không được nhớ lại câu trả lời này.
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, await this.downloads.photoUrl(file, attachmentHeader(file.fileName)));
  }

  private async proofingContext(token: string, req: Request, now: Date): Promise<PublicContext> {
    const ctx = await this.access.resolve(token, req.headers.cookie, now);
    if (ctx.viewOnly) throw new ForbiddenException('Link này chỉ dùng để xem ảnh');
    return ctx;
  }
}

function attachmentHeader(fileName: string): string {
  // Tên dự phòng chỉ giữ ký tự ASCII in được (bỏ dấu ", \) cho trình duyệt cũ; trình duyệt mới đọc filename*.
  const fallback = fileName.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '').trim() || 'anh';
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

function clientIp(req: Request): string {
  // req.ip đã tính theo cấu hình trust proxy (TRUST_PROXY_HOPS); không tự đọc X-Forwarded-For.
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}

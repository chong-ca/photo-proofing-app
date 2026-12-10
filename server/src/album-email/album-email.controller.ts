import { Body, Controller, Headers, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { albumEmailActionSchema } from '@trap-anh/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AlbumEmailSubscriptionsService } from './album-email-subscriptions.service.js';
import { AlbumEmailWorker } from './album-email-worker.service.js';

@Controller('album-email')
export class AlbumEmailController {
  constructor(
    private readonly subscriptions: AlbumEmailSubscriptionsService,
    private readonly worker: AlbumEmailWorker,
  ) {}

  @Post('confirm')
  @HttpCode(200)
  confirm(@Body(new ZodValidationPipe(albumEmailActionSchema)) body: { token: string }) {
    return this.subscriptions.confirm(body.token);
  }

  @Post('unsubscribe')
  @HttpCode(204)
  unsubscribe(@Body(new ZodValidationPipe(albumEmailActionSchema)) body: { token: string }) {
    return this.subscriptions.unsubscribe(body.token);
  }

  @Post('run')
  @HttpCode(204)
  async run(@Headers('authorization') authorization?: string): Promise<void> {
    if (!this.subscriptions.authorizeCron(authorization)) throw new UnauthorizedException();
    await this.worker.run();
  }
}

import { Module } from '@nestjs/common';
import { AlbumEmailController } from './album-email.controller.js';
import { AlbumEmailSubscriptionsService } from './album-email-subscriptions.service.js';
import { AlbumEmailTransport } from './album-email.transport.js';
import { AlbumEmailWorker } from './album-email-worker.service.js';

@Module({
  controllers: [AlbumEmailController],
  providers: [AlbumEmailSubscriptionsService, AlbumEmailTransport, AlbumEmailWorker],
  exports: [AlbumEmailSubscriptionsService, AlbumEmailTransport, AlbumEmailWorker],
})
export class AlbumEmailModule {}

import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { StudioController } from './studio.controller.js';
import { StudioService } from './studio.service.js';
import { StudioNotificationsController } from './studio-notifications.controller.js';
import { StudioNotificationsService } from './studio-notifications.service.js';
import { AlbumTemplatesController } from './album-templates.controller.js';
import { AlbumTemplatesService } from './album-templates.service.js';

@Module({
  imports: [AuthModule],
  controllers: [StudioController, StudioNotificationsController, AlbumTemplatesController],
  providers: [StudioService, StudioNotificationsService, AlbumTemplatesService],
})
export class StudioModule {}

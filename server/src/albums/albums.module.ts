import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AlbumsController } from './albums.controller.js';
import { AlbumsService } from './albums.service.js';
import { PhotoIngestService } from './photo-ingest.service.js';
import { StudioCommentsService } from './studio-comments.service.js';

@Module({
  imports: [AuthModule],
  controllers: [AlbumsController],
  providers: [AlbumsService, PhotoIngestService, StudioCommentsService],
  exports: [PhotoIngestService],
})
export class AlbumsModule {}

import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AlbumEmailModule } from '../album-email/album-email.module.js';
import { AlbumsController } from './albums.controller.js';
import { AlbumsService } from './albums.service.js';
import { DriveImportController } from './drive-import.controller.js';
import { DriveImportService } from './drive-import.service.js';
import { ExtraPhotosService } from './extra-photos.service.js';
import { GoogleDrive } from './google-drive.js';
import { PhotoIngestService } from './photo-ingest.service.js';
import { ProofReviewService } from './proof-review.service.js';
import { StudioProofReviewController } from './studio-proof-review.controller.js';
import { StudioCommentsService } from './studio-comments.service.js';

@Module({
  imports: [AuthModule, AlbumEmailModule],
  controllers: [AlbumsController, DriveImportController, StudioProofReviewController],
  providers: [AlbumsService, DriveImportService, ExtraPhotosService, GoogleDrive, PhotoIngestService, ProofReviewService, StudioCommentsService],
  exports: [ExtraPhotosService, PhotoIngestService, ProofReviewService],
})
export class AlbumsModule {}

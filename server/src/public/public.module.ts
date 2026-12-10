import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AlbumsModule } from '../albums/albums.module.js';
import { AlbumEmailModule } from '../album-email/album-email.module.js';
import { ENV, type Env } from '../config/env.js';
import { ACCESS_TTL_SECONDS } from './album-access.js';
import { CommentsService } from './comments.service.js';
import { DownloadService } from './download.service.js';
import { PinThrottleService } from './pin-throttle.service.js';
import { PublicAccessService } from './public-access.service.js';
import { PublicAlbumsController } from './public-albums.controller.js';
import { PublicProofReviewController } from './public-proof-review.controller.js';
import { PublicAlbumsService } from './public-albums.service.js';

@Module({
  imports: [
    AlbumEmailModule,
    AlbumsModule,
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_SECRET,
        signOptions: { algorithm: 'HS256', expiresIn: ACCESS_TTL_SECONDS },
      }),
    }),
  ],
  controllers: [PublicAlbumsController, PublicProofReviewController],
  providers: [PublicAccessService, PublicAlbumsService, PinThrottleService, CommentsService, DownloadService],
})
export class PublicModule {}

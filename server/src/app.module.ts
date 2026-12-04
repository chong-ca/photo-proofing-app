import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { StorageModule } from './storage/storage.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AlbumsModule } from './albums/albums.module.js';
import { PublicModule } from './public/public.module.js';
import { StudioModule } from './studio/studio.module.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [ConfigModule, PrismaModule, StorageModule, AuthModule, AlbumsModule, PublicModule, StudioModule],
  controllers: [HealthController],
})
export class AppModule {}

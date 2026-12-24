import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { API_PREFIX, configureApp } from './configure-app.js';
import { ENV, type Env } from './config/env.js';
import { StoragePurgeService } from './storage/storage-purge.service.js';
import { StorageService } from './storage/storage.service.js';
import { DriveImportService } from './albums/drive-import.service.js';
import { AlbumEmailWorker } from './album-email/album-email-worker.service.js';

async function bootstrap(): Promise<void> {
  // Biến trong .env được nạp khi khởi động. Sau khi đổi API key, khởi động lại server.
  const rootEnv = new URL('../../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);
  const env = app.get<Env>(ENV);
  const apiPort = Number(process.env.API_PORT ?? 4100);
  if (env.NODE_ENV === 'production') {
    const corsOrigins = [...new Set([...(env.S3_CORS_ORIGIN ? [env.S3_CORS_ORIGIN] : []), ...(env.S3_CORS_ORIGINS ?? [])])];
    if (corsOrigins.length) {
      await app.get(StorageService).configureCors(corsOrigins);
    }
    const web = fileURLToPath(new URL('../../web/dist/', import.meta.url));
    const index = fileURLToPath(new URL('../../web/dist/index.html', import.meta.url));
    app.useStaticAssets(web);
    const express = app.getHttpAdapter().getInstance();
    express.get('/{*path}', (req, res, next) => {
      const path = req.path.toLowerCase();
      if (path === `/${API_PREFIX}` || path.startsWith(`/${API_PREFIX}/`) || !req.accepts('html')) {
        return next();
      }
      // Các link album và studio mở trực tiếp được, còn /api do Nest xử lý.
      res.sendFile(index);
    });
    await app.listen(Number(process.env.PORT ?? apiPort), '0.0.0.0');
  } else {
    const webPort = Number(process.env.WEB_PORT ?? 4101);
    await app.get(StorageService).ensureBucket([`http://localhost:${webPort}`]);
    await app.listen(apiPort);
  }
  app.get(StoragePurgeService).start();
  app.get(DriveImportService).start();
  app.get(AlbumEmailWorker).start();
}

void bootstrap();

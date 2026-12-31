import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { ENV, type Env } from './config/env.js';
import { StorageService } from './storage/storage.service.js';
import { startBackgroundJobs } from './background-jobs.js';
import { AlbumShareService } from './public/album-share.service.js';
import { serveWeb } from './serve-web.js';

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
    const share = app.get(AlbumShareService);
    serveWeb(app, fileURLToPath(new URL('../../web/dist/', import.meta.url)), (token) => share.preview(token, new Date()));
    await app.listen(Number(process.env.PORT ?? apiPort), '0.0.0.0');
  } else {
    const webPort = Number(process.env.WEB_PORT ?? 4101);
    await app.get(StorageService).ensureBucket([`http://localhost:${webPort}`]);
    await app.listen(apiPort);
  }
  if (env.BACKGROUND_JOBS_IN_WEB) startBackgroundJobs(app);
}

void bootstrap();

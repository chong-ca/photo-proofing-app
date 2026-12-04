import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { ENV, type Env } from './config/env.js';
import { StorageService } from './storage/storage.service.js';

async function bootstrap(): Promise<void> {
  const rootEnv = new URL('../../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const app = configureApp(await NestFactory.create(AppModule));
  const env = app.get<Env>(ENV);
  const webPort = Number(process.env.WEB_PORT ?? 4101);
  if (env.NODE_ENV !== 'production') {
    await app.get(StorageService).ensureBucket([`http://localhost:${webPort}`]);
  }
  await app.listen(Number(process.env.API_PORT ?? 4100));
}

void bootstrap();

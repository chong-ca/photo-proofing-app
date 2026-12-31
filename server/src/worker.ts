import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { startBackgroundJobs } from './background-jobs.js';

const DRIVE_IDLE_POLL_MS = 5_000;

/** Tiến trình riêng cho nhập Drive, gửi email và dọn kho ảnh. Không mở cổng HTTP. */
async function bootstrap(): Promise<void> {
  const rootEnv = new URL('../../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  startBackgroundJobs(app, { idlePollMs: DRIVE_IDLE_POLL_MS });
  // Timer của các job đều unref nên tự chúng không giữ được tiến trình sống.
  setInterval(() => undefined, 60 * 60 * 1000);
  new Logger('Worker').log('Worker đã chạy');
}

void bootstrap();

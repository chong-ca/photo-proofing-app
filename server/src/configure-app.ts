import type { INestApplication } from '@nestjs/common';
import type { Express } from 'express';
import { ENV, type Env } from './config/env.js';

export const API_PREFIX = 'api';

// Dùng chung cho main.ts và test, để test chạy đúng cấu hình như lúc chạy thật.
export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();
  const env = app.get<Env>(ENV);
  (app.getHttpAdapter().getInstance() as Express).set('trust proxy', env.TRUST_PROXY_HOPS);
  return app;
}

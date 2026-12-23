import type { INestApplication } from '@nestjs/common';
import type { Express, Request, Response, NextFunction } from 'express';
import { ENV, type Env } from './config/env.js';

export const API_PREFIX = 'api';

// Dùng chung cho main.ts và test, để test chạy đúng cấu hình như lúc chạy thật.
export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();
  const env = app.get<Env>(ENV);
  const express = app.getHttpAdapter().getInstance() as Express;
  express.set('trust proxy', env.TRUST_PROXY_HOPS);
  express.disable('x-powered-by');
  express.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    // Web và API cùng origin; ngăn form/fetch từ website khác sử dụng cookie phiên.
    const site = req.get('Sec-Fetch-Site');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (site === 'cross-site' || site === 'same-site')) {
      res.status(403).json({ statusCode: 403, message: 'Yêu cầu không cùng nguồn gốc' });
      return;
    }
    next();
  });
  return app;
}

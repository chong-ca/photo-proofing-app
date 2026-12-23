import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { healthResponseSchema } from '@trap-anh/shared';
import { AppModule } from '../src/app.module.js';
import { StorageService } from '../src/storage/storage.service.js';
import { configureApp } from '../src/configure-app.js';

describe('GET /api/health', () => {
  let app: INestApplication;
  // getHttpServer() khai báo trả any; ép về kiểu supertest cần để giữ type-safety.
  type App = Parameters<typeof request>[0];
  const http = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('trả 200 với body đúng schema dùng chung', async () => {
    const res = await request(http()).get('/api/health').expect(200);
    const body = healthResponseSchema.parse(res.body);
    expect(body.version).toBe('0.1.0');
  });

  it('time là thời điểm hiện tại, không phải giá trị cache', async () => {
    const before = Date.now();
    const res = await request(http()).get('/api/health').expect(200);
    const t = Date.parse(healthResponseSchema.parse(res.body).time);
    expect(t).toBeGreaterThanOrEqual(before - 1000);
    expect(t).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('readiness kiểm tra DB và bucket, không cache', async () => {
    const response = await request(http()).get('/api/health/ready').expect(200);
    expect(response.body).toEqual({ status: 'ok', database: 'ok', storage: 'ok' });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('readiness trả 503 nếu S3 lỗi và không tiết lộ lỗi nội bộ', async () => {
    const mock = vi.spyOn(app.get(StorageService), 'checkAvailability').mockRejectedValue(new Error('secret internal detail'));
    try {
      const response = await request(http()).get('/api/health/ready').expect(503);
      expect(response.body).toEqual({ status: 'unavailable', database: 'ok', storage: 'unavailable' });
      expect(response.text).not.toContain('secret');
    } finally { mock.mockRestore(); }
  });

  it('không có prefix thì trả 404', async () => {
    await request(http()).get('/health').expect(404);
  });

  it('route không tồn tại trả 404', async () => {
    await request(http()).get('/api/khong-ton-tai').expect(404);
  });

  it('method không hỗ trợ trả 404', async () => {
    await request(http()).post('/api/health').expect(404);
  });
});

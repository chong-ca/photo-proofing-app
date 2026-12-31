import 'reflect-metadata';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serveWeb } from './serve-web.js';

@Controller('api/ping')
class PingController {
  @Get()
  ping() {
    return { ok: true };
  }
}

@Module({ controllers: [PingController] })
class PingModule {}

describe('serveWeb', () => {
  let app: NestExpressApplication;
  let webDir: string;
  const get = (path: string, accept = 'text/html') => request(app.getHttpServer()).get(path).set('Accept', accept);

  beforeAll(async () => {
    webDir = await mkdtemp(join(tmpdir(), 'serve-web-'));
    await Promise.all([
      writeFile(join(webDir, 'index.html'), 'trang chu'),
      writeFile(join(webDir, 'en.html'), 'home page'),
      writeFile(join(webDir, 'app.html'), 'khung ung dung'),
      writeFile(join(webDir, 'robots.txt'), 'User-agent: *'),
    ]);
    app = await NestFactory.create<NestExpressApplication>(PingModule, { logger: false });
    serveWeb(app, webDir);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await rm(webDir, { recursive: true });
  });

  it.each([['/', 'trang chu'], ['/en', 'home page'], ['/en/', 'home page'], ['/?utm_source=zalo', 'trang chu']])(
    '%s trả HTML dựng sẵn và cho Google lập chỉ mục',
    async (path, html) => {
      const res = await get(path).expect(200);
      expect(res.text).toBe(html);
      expect(res.headers).not.toHaveProperty('x-robots-tag');
    },
  );

  it.each(['/a/token-khach', '/a/token-khach/', '/studio', '/studio/demo', '/studio/albums/1', '/admin/login', '/thong-bao-email', '/health'])(
    '%s mở được nhưng chặn lập chỉ mục',
    async (path) => {
      const res = await get(path).expect(200);
      expect(res.text).toBe('khung ung dung');
      expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
    },
  );

  it.each(['/trang-khong-co', '/a', '/a/token/them', '/studiox', '/english', '/sitemap-cu.xml'])(
    '%s trả 404 kèm khung ứng dụng để hiện trang không tìm thấy',
    async (path) => {
      const res = await get(path).expect(404);
      expect(res.text).toBe('khung ung dung');
      expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
    },
  );

  it('file tĩnh và API không bị khung ứng dụng che', async () => {
    expect((await get('/robots.txt').expect(200)).text).toBe('User-agent: *');
    expect((await get('/api/ping').expect(200)).body).toEqual({ ok: true });
    expect((await get('/api/khong-co').expect(404)).text).not.toBe('khung ung dung');
  });

  it('ảnh thiếu trả 404, không trả HTML', async () => {
    const res = await get('/brand/mat.png', 'image/png').expect(404);
    expect(res.text).not.toBe('khung ung dung');
  });
});

import 'reflect-metadata';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serveWeb, type SharePreview } from './serve-web.js';

@Controller('api/ping')
class PingController {
  @Get()
  ping() {
    return { ok: true };
  }
}

@Module({ controllers: [PingController] })
class PingModule {}

const SHELL = '<head><meta name="description" content="Mô tả chung" /><title>Tráp Ảnh</title></head>khung ung dung';
const PREVIEWS: Record<string, SharePreview> = {
  'Token-Khach': { title: 'Cưới Minh & Lan – ABC Studio', description: 'ABC Studio gửi bạn album ảnh.', imagePath: '/api/public/a/Token-Khach/share.jpg?v=1' },
  'khong-logo': { title: 'ABC Studio', description: 'Mô tả', imagePath: null },
  'ten-la': { title: '</title><script>alert("x")</script> $& $1', description: '"><img src=x>', imagePath: null },
};

describe('serveWeb', () => {
  let app: NestExpressApplication;
  let webDir: string;
  const get = (path: string, accept = 'text/html') => request(app.getHttpServer()).get(path).set('Accept', accept);

  beforeAll(async () => {
    webDir = await mkdtemp(join(tmpdir(), 'serve-web-'));
    await Promise.all([
      writeFile(join(webDir, 'index.html'), 'trang chu'),
      writeFile(join(webDir, 'en.html'), 'home page'),
      writeFile(join(webDir, 'app.html'), SHELL),
      writeFile(join(webDir, 'robots.txt'), 'User-agent: *'),
    ]);
    app = await NestFactory.create<NestExpressApplication>(PingModule, { logger: false });
    serveWeb(app, webDir, (token) => token === 'loi' ? Promise.reject(new Error('DB hỏng')) : Promise.resolve(PREVIEWS[token] ?? null));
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
      expect(res.text).toBe(SHELL);
      expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
    },
  );

  it.each(['/trang-khong-co', '/a', '/a/token/them', '/studiox', '/english', '/sitemap-cu.xml'])(
    '%s trả 404 kèm khung ứng dụng để hiện trang không tìm thấy',
    async (path) => {
      const res = await get(path).expect(404);
      expect(res.text).toBe(SHELL);
      expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
    },
  );

  it('file tĩnh và API không bị khung ứng dụng che', async () => {
    expect((await get('/robots.txt').expect(200)).text).toBe('User-agent: *');
    expect((await get('/api/ping').expect(200)).body).toEqual({ ok: true });
    expect((await get('/api/khong-co').expect(404)).text).not.toBe(SHELL);
  });

  it('ảnh thiếu trả 404, không trả HTML', async () => {
    const res = await get('/brand/mat.png', 'image/png').expect(404);
    expect(res.text).not.toBe(SHELL);
  });

  describe('xem trước link album', () => {
    function parse(html: string) {
      const og: Record<string, string | undefined> = {};
      for (const [, name = '', content] of html.matchAll(/<meta property="og:([a-z_]+)" content="([^"]*)">/g)) og[name] = content;
      return { title: /<title>(.*?)<\/title>/.exec(html)?.[1], og };
    }

    it('hiện tên album, tên studio và logo, vẫn chặn Google', async () => {
      const res = await get('/a/Token-Khach').set('Host', 'trapanh.shop').expect(200);
      const { title, og } = parse(res.text);
      expect(title).toBe('Cưới Minh &amp; Lan – ABC Studio');
      expect(og).toEqual({
        type: 'website',
        title: 'Cưới Minh &amp; Lan – ABC Studio',
        description: 'ABC Studio gửi bạn album ảnh.',
        image: 'https://trapanh.shop/api/public/a/Token-Khach/share.jpg?v=1',
      });
      expect(res.text).not.toContain('Mô tả chung');
      expect(res.text).toContain('khung ung dung');
      expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
      expect(res.headers['cache-control']).toBe('no-cache');
    });

    it('studio chưa có logo thì không gắn ảnh', async () => {
      expect(parse((await get('/a/khong-logo').expect(200)).text).og).not.toHaveProperty('image');
    });

    it('tên album chứa HTML không chạy được mã', async () => {
      const { text } = await get('/a/ten-la').expect(200);
      expect(text).not.toContain('<script');
      expect(text).not.toContain('<img');
      expect(text).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; $&amp; $1');
    });

    it('không đọc được album thì trang vẫn mở', async () => {
      expect((await get('/a/loi').expect(200)).text).toBe(SHELL);
    });
  });
});

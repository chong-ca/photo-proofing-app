import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { loadEnv } from '../src/config/env.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { MOBILE_PREVIEW_WIDTH, thumbKey } from '../src/storage/storage-keys.js';
import { StorageService } from '../src/storage/storage.service.js';

async function main() {
  const { values } = parseArgs({ options: { album: { type: 'string' } } });
  const rootEnv = new URL('../../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  const storage = new StorageService(loadEnv());
  const prisma = new PrismaService();
  let after: string | undefined;
  let saved = 0;
  let failed = 0;
  try {
    for (;;) {
      const photos = await prisma.photo.findMany({
        where: {
          ...(after ? { id: { gt: after } } : {}),
          ...(values.album ? { albumId: values.album } : {}),
          album: { filesPurgeStartedAt: null },
          width: { gt: MOBILE_PREVIEW_WIDTH },
          hasMobilePreview: false,
        },
        orderBy: { id: 'asc' },
        select: { id: true, albumId: true },
        take: 100,
      });
      if (photos.length === 0) break;
      for (const photo of photos) {
        const { id, albumId } = photo;
        after = id;
        try {
          const written = await prisma.$transaction(async (tx) => {
            const [album] = await tx.$queryRaw<{ active: boolean }[]>`
              SELECT files_purge_started_at IS NULL AS active FROM album WHERE id = ${albumId}::uuid FOR SHARE`;
            if (!album?.active) return false;
            // Khoá ảnh để tránh trùng lượt backfill hoặc ghi lại bản chỉnh sửa vừa bị thay.
            const [pending] = await tx.$queryRaw<{ id: string }[]>`
              SELECT id FROM photo WHERE id = ${id}::uuid AND NOT has_mobile_preview FOR UPDATE`;
            if (!pending) return false;
            const key = thumbKey(albumId, id, MOBILE_PREVIEW_WIDTH);
            const signal = AbortSignal.timeout(20_000);
            if (await storage.headSize(key, signal) === null) {
              const existing = await storage.getBytes(thumbKey(albumId, id, 1600), signal);
              const preview = await sharp(existing)
                .resize({ width: MOBILE_PREVIEW_WIDTH, withoutEnlargement: true })
                .webp({ quality: 80 })
                .toBuffer();
              await storage.put(key, preview, 'image/webp', signal);
            }
            await tx.photo.update({ where: { id }, data: { hasMobilePreview: true } });
            return true;
          }, { timeout: 30_000 });
          if (written) saved++;
        } catch (err) {
          failed++;
          console.error(`Không tạo được preview cho ảnh ${id}`, err);
        }
      }
    }
  } finally {
    await prisma.$disconnect();
  }
  console.log(`Đã cập nhật ${saved} ảnh, lỗi ${failed} ảnh.`);
  if (failed) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});

import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { loadEnv } from '../src/config/env.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { StorageService } from '../src/storage/storage.service.js';
import { PhotoIngestService } from '../src/albums/photo-ingest.service.js';
import { DEFAULT_FOLDER_NAME } from '../src/albums/albums.service.js';
import { hashSecret } from '../src/auth/password.js';
import { originalsPrefix } from '../src/storage/storage-keys.js';

export const SEED_STUDIO_SLUG = 'studio-demo';
export const SEED_OWNER_EMAIL = 'owner@studio-demo.local';
export const SEED_ALBUM_CODE = 'DEMO-DH-01';
export const SEED_PHOTO_COUNT = 30;
export const SEED_SAMPLE_ALBUM_CODE = 'DEMO-SAMPLE-01';
export const SEED_ADMIN_EMAIL = 'admin@proofing.local';

const SEED_PLANS = [
  { code: 'free', name: 'Miễn phí', priceVnd: 0, albumsPerMonth: 5, isDefault: true, sortOrder: 0 },
  { code: 'studio', name: 'Studio', priceVnd: 399_000, albumsPerMonth: 30, isDefault: false, sortOrder: 1 },
  { code: 'pro', name: 'Pro', priceVnd: 799_000, albumsPerMonth: null, isDefault: false, sortOrder: 2 },
];

const SAMPLE_CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const TAG_PRESETS = ['Làm mịn da', 'Xoá người thừa', 'Chỉnh sáng', 'In khổ lớn', 'Giữ màu gốc'];

// Mốc cố định để seed ra cùng một dữ liệu ở mọi lần chạy (giờ VN, khớp offset mặc định khi đọc EXIF).
const SHOOT_START = Date.parse('2026-11-25T08:00:00+07:00');
const DAY_MS = 86_400_000;

export interface SeedDeps {
  prisma: PrismaService;
  storage: StorageService;
  ingestion: PhotoIngestService;
}

export function seedFileName(i: number): string {
  return `NTH_${String(3551 + i).padStart(4, '0')}.jpg`;
}

// Cứ 10 ảnh có 1 ảnh không có EXIF, để luôn có dữ liệu cho case takenAt = null.
export function seedHasExif(i: number): boolean {
  return i % 10 !== 9;
}

/**
 * Chạy lại an toàn: bản ghi đã có được giữ nguyên (không đè thay đổi tay), ảnh thiếu được tạo bù.
 * `ownerPassword` vắng thì không tạo tài khoản đăng nhập.
 */
export interface SeededAlbum {
  albumId: string;
  publicToken: string;
}

export async function seed(
  deps: SeedDeps,
  ownerPassword?: string,
  options: { sampleDir?: string } = {},
): Promise<SeededAlbum & { sample?: SeededAlbum }> {
  const { prisma, storage, ingestion } = deps;
  const { album, folderId } = await prisma.$transaction(async (tx) => {
    const studio = await tx.studio.upsert({
      where: { slug: SEED_STUDIO_SLUG },
      update: {},
      create: { slug: SEED_STUDIO_SLUG, name: 'Studio Demo', phone: '0900000000' },
    });

    if (ownerPassword) {
      await tx.user.upsert({
        where: { email: SEED_OWNER_EMAIL },
        update: {},
        create: {
          studioId: studio.id,
          email: SEED_OWNER_EMAIL,
          passwordHash: await hashSecret(ownerPassword),
          role: 'OWNER',
        },
      });
    }

    for (const [i, label] of TAG_PRESETS.entries()) {
      await tx.tagPreset.upsert({
        where: { studioId_label: { studioId: studio.id, label } },
        update: {},
        create: { studioId: studio.id, label, sortOrder: i },
      });
    }

    const now = Date.now();
    const album = await tx.album.upsert({
      where: { studioId_code: { studioId: studio.id, code: SEED_ALBUM_CODE } },
      update: {},
      create: {
        studioId: studio.id,
        code: SEED_ALBUM_CODE,
        title: 'Lễ đính hôn Minh Anh & Quốc Bảo',
        status: 'SELECTING',
        quota: 10,
        selectionDeadline: new Date(now + 14 * DAY_MS),
        storageExpiresAt: new Date(now + 180 * DAY_MS),
        publicToken: randomBytes(24).toString('base64url'),
      },
    });

    const folder = await tx.folder.upsert({
      where: { albumId_name: { albumId: album.id, name: DEFAULT_FOLDER_NAME } },
      update: {},
      create: { albumId: album.id, name: DEFAULT_FOLDER_NAME },
    });
    return { album, folderId: folder.id };
  });

  const existing = new Set(
    (await prisma.photo.findMany({ where: { folderId }, select: { fileName: true } })).map((p) => p.fileName),
  );
  for (let i = 0; i < SEED_PHOTO_COUNT; i++) {
    const fileName = seedFileName(i);
    if (existing.has(fileName)) continue;
    // Key cố định theo tên file: seed chạy dở rồi chạy lại sẽ ghi đè đúng file, không sinh rác.
    const key = `${originalsPrefix(album.id)}seed-${fileName}`;
    await storage.put(key, await renderSampleJpeg(i), 'image/jpeg');
    const result = await ingestion.ingest({ albumId: album.id, folderId, fileName, key });
    if (result.kind !== 'created' && result.kind !== 'existing') {
      throw new Error(`Seed không ingest được ${fileName}: ${result.kind}`);
    }
  }

  if (album.coverPhotoId === null) {
    const first = await prisma.photo.findFirstOrThrow({ where: { albumId: album.id }, orderBy: { fileName: 'asc' } });
    await prisma.album.update({ where: { id: album.id }, data: { coverPhotoId: first.id } });
  }

  const sample = options.sampleDir ? await seedSampleAlbum(deps, album.studioId, options.sampleDir) : undefined;
  return { albumId: album.id, publicToken: album.publicToken, ...(sample ? { sample } : {}) };
}

/**
 * Album thứ hai dùng ảnh thật trên máy dev (không commit), để xem giao diện với ảnh chụp thật.
 * Thư mục không có hoặc không có ảnh thì bỏ qua, seed vẫn chạy như máy không có ảnh mẫu.
 */
async function seedSampleAlbum(
  { prisma, storage, ingestion }: SeedDeps,
  studioId: string,
  dir: string,
): Promise<SeededAlbum | undefined> {
  const files = existsSync(dir)
    ? (await readdir(dir)).filter((f) => !f.startsWith('.') && extname(f).toLowerCase() in SAMPLE_CONTENT_TYPES).sort()
    : [];
  if (files.length === 0) return undefined;

  const { album, folderId } = await prisma.$transaction(async (tx) => {
    const now = Date.now();
    const album = await tx.album.upsert({
      where: { studioId_code: { studioId, code: SEED_SAMPLE_ALBUM_CODE } },
      update: {},
      create: {
        studioId,
        code: SEED_SAMPLE_ALBUM_CODE,
        title: 'Album mẫu (ảnh thật)',
        status: 'SELECTING',
        quota: 40,
        selectionDeadline: new Date(now + 14 * DAY_MS),
        storageExpiresAt: new Date(now + 180 * DAY_MS),
        publicToken: randomBytes(24).toString('base64url'),
      },
    });
    const folder = await tx.folder.upsert({
      where: { albumId_name: { albumId: album.id, name: DEFAULT_FOLDER_NAME } },
      update: {},
      create: { albumId: album.id, name: DEFAULT_FOLDER_NAME },
    });
    return { album, folderId: folder.id };
  });

  const existing = new Set(
    (await prisma.photo.findMany({ where: { folderId }, select: { fileName: true } })).map((p) => p.fileName),
  );
  for (const fileName of files) {
    if (existing.has(fileName)) continue;
    const key = `${originalsPrefix(album.id)}sample-${fileName}`;
    try {
      await storage.put(key, await readFile(join(dir, fileName)), SAMPLE_CONTENT_TYPES[extname(fileName).toLowerCase()] ?? 'image/jpeg');
      const result = await ingestion.ingest({ albumId: album.id, folderId, fileName, key });
      if (result.kind !== 'created' && result.kind !== 'existing') throw new Error(result.kind);
    } catch (err) {
      // Một ảnh hỏng trong thư mục mẫu không đáng làm hỏng cả lượt seed hàng trăm ảnh.
      console.warn(`Bỏ qua ảnh mẫu ${fileName}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (album.coverPhotoId === null) {
    const first = await prisma.photo.findFirst({ where: { albumId: album.id }, orderBy: { fileName: 'asc' } });
    if (first) await prisma.album.update({ where: { id: album.id }, data: { coverPhotoId: first.id } });
  }
  return { albumId: album.id, publicToken: album.publicToken };
}

async function renderSampleJpeg(i: number): Promise<Buffer> {
  const portrait = i % 3 === 0;
  const [w, h] = portrait ? [1600, 2400] : [2400, 1600];
  const hue = (i * 37) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${hue},55%,78%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},45%,42%)"/>
    </linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <text x="50%" y="50%" font-family="sans-serif" font-size="${Math.round(w / 14)}" fill="white"
      text-anchor="middle" dominant-baseline="middle">${seedFileName(i)}</text>
  </svg>`;
  let img = sharp(Buffer.from(svg)).jpeg({ quality: 82 });
  if (seedHasExif(i)) {
    const t = new Date(SHOOT_START + i * 120_000 + 7 * 3_600_000);
    const stamp = t.toISOString().slice(0, 19).replace('T', ' ').replace(/-/g, ':');
    img = img.withExif({ IFD2: { DateTimeOriginal: stamp } });
  }
  return img.toBuffer();
}

/**
 * Dữ liệu cấp nền tảng: các gói mẫu và tài khoản super admin.
 * Chỉ tạo gói khi bảng còn rỗng để không ghi đè giá admin đã sửa; chạy lại không đổi gì.
 */
export async function seedPlatform(prisma: PrismaClient, adminPassword?: string): Promise<void> {
  const passwordHash = adminPassword ? await hashSecret(adminPassword) : null;
  await prisma.$transaction(async (tx) => {
    if ((await tx.plan.count()) === 0) await tx.plan.createMany({ data: SEED_PLANS, skipDuplicates: true });
    if (passwordHash) {
      await tx.platformAdmin.upsert({
        where: { email: SEED_ADMIN_EMAIL },
        update: {},
        create: { email: SEED_ADMIN_EMAIL, passwordHash },
      });
    }
  });
}

async function main(): Promise<void> {
  const rootEnv = new URL('../../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  // Khởi tạo tay thay vì qua Nest DI: seed chạy bằng tsx (esbuild), không emit decorator
  // metadata nên Nest không resolve được dependency.
  const prisma = new PrismaService();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  try {
    if (process.argv.includes('--platform-only')) {
      await seedPlatform(prisma, adminPassword);
      if (adminPassword) console.log(`Super admin: ${SEED_ADMIN_EMAIL}, đăng nhập ở /admin`);
      return;
    }

    const storage = new StorageService(loadEnv());
    const ingestion = new PhotoIngestService(prisma, storage);
    await storage.ensureBucket([`http://localhost:${process.env.WEB_PORT ?? 4101}`]);
    const sampleDir = fileURLToPath(new URL('../../sample_albums', import.meta.url));
    const { publicToken, sample } = await seed({ prisma, storage, ingestion }, process.env.SEED_OWNER_PASSWORD, { sampleDir });
    await seedPlatform(prisma, adminPassword);
    console.log(`Seed xong. Đăng nhập: ${SEED_OWNER_EMAIL}. Link khách: /a/${publicToken}`);
    if (adminPassword) console.log(`Super admin: ${SEED_ADMIN_EMAIL}, đăng nhập ở /admin`);
    if (sample) console.log(`Album mẫu ảnh thật: /a/${sample.publicToken}`);
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}

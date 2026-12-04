import { execFileSync } from 'node:child_process';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { createPrismaAdapter } from '../src/prisma/prisma.service.js';
import { loadEnv } from '../src/config/env.js';
import { StorageService } from '../src/storage/storage.service.js';
import { buildTestEnv } from './test-env.js';

// Tạo DB test nếu chưa có rồi chạy migrate deploy: test luôn chạy trên đúng schema của migration.
export default async function globalSetup(): Promise<void> {
  // Không đọc process.env: `test.env` của vitest chỉ áp cho worker, ở đây biến môi trường
  // vẫn là cấu hình dev.
  const env = buildTestEnv();
  const testUrl = env.DATABASE_URL;
  if (!testUrl) throw new Error('buildTestEnv() thiếu DATABASE_URL');

  const dbName = new URL(testUrl).pathname.slice(1);
  const admin = new URL(testUrl);
  admin.pathname = '/postgres';

  const prisma = new PrismaClient({ adapter: createPrismaAdapter(admin.toString()) });
  try {
    const rows = await prisma.$queryRaw<unknown[]>`SELECT 1 FROM pg_database WHERE datname = ${dbName}`;
    // Tên DB không bind được làm tham số; đã kiểm tra hậu tố _test ở resolveTestDatabaseUrl.
    if (rows.length === 0) await prisma.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  } finally {
    await prisma.$disconnect();
  }

  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: 'pipe',
  });

  await new StorageService(loadEnv(env)).ensureBucket(['http://localhost:4101']);
}

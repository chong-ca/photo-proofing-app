import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 không tự đọc .env. Dùng loader có sẵn của Node, khỏi thêm dotenv.
// Biến đã có trong môi trường (CI, test) vẫn được ưu tiên.
const rootEnv = new URL('../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // `prisma generate` chạy cả khi không có DB (postinstall, CI): placeholder để
    // config không throw. Lệnh cần kết nối thật sẽ báo lỗi kết nối rõ ràng.
    url: process.env.DATABASE_URL ?? 'postgresql://placeholder@localhost:5436/placeholder',
  },
});

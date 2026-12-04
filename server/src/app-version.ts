import { readFileSync } from 'node:fs';

// Đường dẫn tương đối đúng cho cả src/ (test) lẫn dist/ (build): cả hai đều nằm ngay dưới server/.
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export const APP_VERSION = pkg.version;

import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadEnv } from '../src/config/env.js';
import { StorageService } from '../src/storage/storage.service.js';

const DECLARED = 2_000;

/** Thử kho ảnh thật: chữ ký có khoá đúng dung lượng không, CORS có cho web upload không. */
async function main() {
  const { values } = parseArgs({ options: { origin: { type: 'string' } } });
  const rootEnv = new URL('../../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  const env = loadEnv();
  const storage = new StorageService(env);
  const prefix = `_check/${randomUUID()}/`;
  let failed = 0;
  const report = (name: string, ok: boolean, detail: string) => {
    if (!ok) failed += 1;
    console.log(`${ok ? 'ĐẠT ' : 'HỎNG'} ${name}: ${detail}`);
  };
  const put = async (name: string, size: number) => {
    const key = prefix + name;
    const url = await storage.presignPut(key, 'image/jpeg', DECLARED);
    const res = await fetch(url, { method: 'PUT', body: Buffer.alloc(size, 1), headers: { 'Content-Type': 'image/jpeg' } });
    await res.arrayBuffer();
    return { status: res.status, stored: await storage.headSize(key), url, key };
  };

  console.log(`Kho: ${env.S3_ENDPOINT ? new URL(env.S3_ENDPOINT).host.replace(/^[0-9a-f]{32}/, '<account>') : 'AWS'}`);
  try {
    await storage.checkAvailability();
    report('HeadBucket (readiness)', true, 'được phép');

    const exact = await put('exact.jpg', DECLARED);
    report('đúng dung lượng', exact.status === 200 && exact.stored === DECLARED, `HTTP ${exact.status}`);
    for (const [name, size] of [
      ['lớn hơn 1 byte', DECLARED + 1],
      ['lớn hơn nhiều', 1_000_000],
      ['nhỏ hơn 1 byte', DECLARED - 1],
    ] as const) {
      const result = await put(`${randomUUID()}.jpg`, size);
      report(`từ chối file ${name}`, result.status === 403 && result.stored === null, `HTTP ${result.status}, ${result.stored === null ? 'không lưu' : 'ĐÃ LƯU'}`);
    }

    const download = await fetch(await storage.presignDownload(exact.key, 'attachment; filename="a.jpg"', 'image/jpeg'));
    report('tải về', download.ok && (await download.arrayBuffer()).byteLength === DECLARED
      && download.headers.get('content-disposition') === 'attachment; filename="a.jpg"', `HTTP ${download.status}`);

    if (values.origin) {
      const preflight = await fetch(exact.url, {
        method: 'OPTIONS',
        headers: { Origin: values.origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'content-type' },
      });
      const allowed = preflight.headers.get('access-control-allow-origin');
      report(`CORS cho ${values.origin}`, preflight.ok && (allowed === values.origin || allowed === '*'), `HTTP ${preflight.status}, ${allowed ?? 'không cho phép'}`);
    }
  } finally {
    await storage.deletePrefix(prefix);
  }
  report('dọn file thử', true, 'xong');
  if (failed > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  // Lỗi của SDK chứa cả request; chỉ in tên và thông báo để không lộ chữ ký.
  console.error(`HỎNG không thử được kho: ${err instanceof Error ? `${err.name}: ${err.message}` : 'lỗi không rõ'}`);
  process.exitCode = 1;
});

// Local benchmark: node --import tsx e2e/benchmarks/upload-queue.ts [path-to-jpeg-folder] [fresh|mixed|finalize]
// Real JPEG decode/WebP encode, simulated shared bandwidth and storage/API latency.
// No network requests, DB, credentials or production writes.
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import sharp from 'sharp';
import { runUploads, type UploadItem, type UploadTransport } from '../../web/src/studio/upload-queue.js';
import { THUMB_WIDTHS } from '../../server/src/storage/storage-keys.js';

const dir = resolve(process.argv[2] ?? 'sample_albums');
const names = (await readdir(dir)).filter((name) => /\.jpe?g$/i.test(name)).sort().slice(0, 12);
if (names.length < 12) throw new Error('Need at least 12 JPEG images');
const files = await Promise.all(names.map(async (name) => new File([await readFile(resolve(dir, name))], name, { type: 'image/jpeg' })));
const mb = files.reduce((sum, f) => sum + f.size, 0) / 1e6;
console.log(`12 JPEGs, ${mb.toFixed(1)} MB, simulated 200 Mbps shared link, 3 server ingest slots`);

function pool(limit: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async (work: () => Promise<void>) => {
    if (active >= limit) await new Promise<void>((r) => waiting.push(r));
    else active++;
    try { await work(); } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

async function bench(concurrency: number, mode: 'fresh' | 'mixed' | 'finalize') {
  const bytes = new Map<string, Buffer>();
  const items: UploadItem[] = files.map((file, index) => ({
    id: file.name, file, status: 'queued', progress: 0, error: null,
    uploadedKey: mode === 'finalize' || (mode === 'mixed' && index % 3 === 0) ? file.name : undefined,
  }));
  for (const item of items) if (item.uploadedKey) bytes.set(item.uploadedKey, Buffer.from(await item.file.arrayBuffer()));
  const link = pool(1);
  const ingest = pool(3);
  const latencies: number[] = [];
  let done = 0;
  let errors = 0;
  let putCount = 0;
  let pending = 0;
  let peakPending = 0;
  const transport: UploadTransport = {
    presign: async (batch) => {
      await sleep(50);
      return batch.map((f) => ({ key: f.name, url: f.name }));
    },
    put: async (key, file, progress) => {
      putCount++;
      await sleep(50);
      await link(async () => {
        await sleep(file.size / 25_000); // 200 Mbps aggregate link, ms
        bytes.set(key, Buffer.from(await file.arrayBuffer()));
        progress(1);
      });
    },
    finalize: async (key) => {
      const started = performance.now();
      peakPending = Math.max(peakPending, ++pending);
      try {
        await ingest(async () => {
          await sleep(80); // Simulated HEAD/GET/database/storage round trips.
          const source = bytes.get(key);
          if (!source) throw new Error('missing object');
          const { data, info } = await sharp(source).rotate().resize({ width: 1600, withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
          for (const width of THUMB_WIDTHS) {
            await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
              .resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
          }
          bytes.delete(key);
        });
      } finally {
        pending--;
        latencies.push(performance.now() - started);
      }
    },
  };
  const started = performance.now();
  await runUploads(items, transport, {
    concurrency, retryDelayMs: 0,
    onUpdate: (_, { status }) => {
      if (status === 'done') done++;
      if (status === 'error') errors++;
    },
  });
  latencies.sort((a, b) => a - b);
  if (done !== items.length || errors || putCount !== (mode === 'fresh' ? 12 : mode === 'mixed' ? 8 : 0)) throw new Error('Unexpected benchmark result');
  return {
    seconds: (performance.now() - started) / 1000,
    p95: latencies[Math.ceil(latencies.length * 0.95) - 1]! / 1000,
    peakPending, done, putCount,
  };
}

const modes = (['fresh', 'mixed', 'finalize'] as const).filter((mode) => !process.argv[3] || mode === process.argv[3]);
if (!modes.length) throw new Error('Invalid mode');
const results = [];
for (const mode of modes) {
  for (const concurrency of [3, 4, 5, 6, 6, 5, 4, 3]) {
    const result = await bench(concurrency, mode);
    results.push({ mode, concurrency, ...result });
    console.log(JSON.stringify({ mode, concurrency, ...result }));
  }
}
for (const concurrency of [3, 4, 5, 6]) {
  const runs = results.filter((r) => r.concurrency === concurrency);
  const avg = (mode: 'fresh' | 'mixed' | 'finalize', key: 'seconds' | 'p95') => {
    const samples = runs.filter((r) => r.mode === mode);
    return (samples.reduce((sum, r) => sum + r[key], 0) / samples.length).toFixed(2);
  };
  console.log(`workers=${concurrency}: ${modes.map((mode) => `${mode} avg=${avg(mode, 'seconds')}s p95=${avg(mode, 'p95')}s`).join('; ')}`);
}

import { Worker } from 'node:worker_threads';
import sharp, { type Sharp } from 'sharp';
import type { HeicThreadResult } from './heic-decode-thread.js';

const DECODE_TIMEOUT_MS = 30_000;
// Vitest chạy thẳng source .ts (Node tự bỏ kiểu), bản build chạy .js.
const THREAD = new URL(`./heic-decode-thread${import.meta.url.endsWith('.ts') ? '.ts' : '.js'}`, import.meta.url);

/** Bộ giải mã chết hoặc quá giờ, khác với ảnh hỏng. */
export class HeicDecoderError extends Error {
  override name = 'HeicDecoderError';
}

let previous: Promise<unknown> = Promise.resolve();

/** Giải mã HEIC trong thread riêng vì libheif chạy đồng bộ, mỗi ảnh 20MP chặn event loop khoảng một giây. */
export function decodeHeic(bytes: Buffer): Promise<Sharp> {
  // Mỗi lần một ảnh: điểm ảnh thô 20MP chiếm khoảng 80MB, chưa kể bộ nhớ WASM.
  const decoded = previous.then(() => runThread(bytes));
  previous = decoded.catch(() => undefined);
  return decoded.then((result) => {
    if ('invalid' in result) throw new Error(result.invalid);
    return sharp(result.data, { raw: { width: result.width, height: result.height, channels: 4 } });
  });
}

function runThread(bytes: Buffer): Promise<HeicThreadResult> {
  return new Promise((resolve, reject) => {
    const thread = new Worker(THREAD, { workerData: bytes });
    const timer = setTimeout(() => {
      reject(new HeicDecoderError('Giải mã HEIC quá giờ'));
      void thread.terminate();
    }, DECODE_TIMEOUT_MS);
    thread.once('message', resolve);
    thread.once('error', (err) => reject(new HeicDecoderError(`Thread giải mã HEIC lỗi: ${String(err)}`)));
    thread.once('exit', (code) => {
      clearTimeout(timer);
      reject(new HeicDecoderError(`Thread giải mã HEIC dừng sớm (${code})`));
    });
  });
}

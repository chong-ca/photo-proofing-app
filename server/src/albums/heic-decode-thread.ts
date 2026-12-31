import { createRequire } from 'node:module';
import { parentPort, workerData } from 'node:worker_threads';

interface HeifPixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

interface HeifImage {
  get_width(): number;
  get_height(): number;
  is_primary(): boolean;
  display(pixels: HeifPixels, callback: (pixels: HeifPixels | null) => void): void;
}

export type HeicThreadResult = { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> } | { invalid: string };

const MAX_HEIC_PIXELS = 50_000_000;

// Thread kết thúc sau mỗi ảnh nên không cần tự giải phóng bộ nhớ WASM.
async function decode(bytes: Uint8Array): Promise<HeicThreadResult> {
  const { HeifDecoder } = createRequire(import.meta.url)('libheif-js/wasm-bundle.js') as {
    HeifDecoder: new () => { decode(bytes: Uint8Array): HeifImage[] };
  };
  const images = new HeifDecoder().decode(bytes);
  const primary = images.find((image) => image.is_primary()) ?? images[0];
  if (!primary) return { invalid: 'Missing HEIC image' };
  const width = primary.get_width();
  const height = primary.get_height();
  if (width <= 0 || height <= 0 || width * height > MAX_HEIC_PIXELS) return { invalid: 'Invalid HEIC dimensions' };

  // libheif applies the container rotation and mirroring during decode.
  const pixels = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  const decoded = await new Promise<HeifPixels | null>((resolve) => primary.display(pixels, resolve));
  return decoded ? pixels : { invalid: 'Could not decode HEIC image' };
}

// libheif ném lỗi khi file hỏng: báo là ảnh không hợp lệ, không phải sự cố của thread.
const result = await decode(workerData as Uint8Array).catch((err: unknown): HeicThreadResult => ({ invalid: String(err) }));
parentPort?.postMessage(result, 'data' in result ? [result.data.buffer] : []);

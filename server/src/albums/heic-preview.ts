import { createRequire } from 'node:module';
import sharp from 'sharp';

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
  free(): void;
}

interface HeifDecoder {
  decode(bytes: Buffer): HeifImage[];
}

const require = createRequire(import.meta.url);
const MAX_HEIC_PIXELS = 50_000_000;
let decoder: HeifDecoder | undefined;
let previousPreview = Promise.resolve();

export function heicPreview(bytes: Buffer, maxWidth: number) {
  // The decoder owns one context at a time. Finish resizing before decoding the next full-size image.
  const preview = previousPreview.then(() => decodePreview(bytes, maxWidth));
  previousPreview = preview.then(() => undefined, () => undefined);
  return preview;
}

async function decodePreview(bytes: Buffer, maxWidth: number) {
  if (!decoder) {
    const { HeifDecoder } = require('libheif-js/wasm-bundle.js') as { HeifDecoder: new () => HeifDecoder };
    decoder = new HeifDecoder();
  }
  const images = decoder.decode(bytes);
  try {
    const primary = images.find((image) => image.is_primary()) ?? images[0];
    if (!primary) throw new Error('Missing HEIC image');
    const width = primary.get_width();
    const height = primary.get_height();
    if (width <= 0 || height <= 0 || width * height > MAX_HEIC_PIXELS) throw new Error('Invalid HEIC dimensions');

    const pixels = { width, height, data: new Uint8ClampedArray(width * height * 4) };
    await new Promise<void>((resolve, reject) => {
      primary.display(pixels, (decoded) => decoded ? resolve() : reject(new Error('Could not decode HEIC image')));
    });

    // libheif applies the container rotation and mirroring during decode.
    const { data, info } = await sharp(pixels.data, { raw: { width, height, channels: 4 } })
      .resize({ width: maxWidth, withoutEnlargement: true })
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { width, height, preview: { data, raw: { width: info.width, height: info.height, channels: info.channels } } };
  } finally {
    for (const image of images) image.free();
  }
}

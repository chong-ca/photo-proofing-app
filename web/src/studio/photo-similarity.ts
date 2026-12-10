import type { StudioPhoto } from '@trap-anh/shared';

const SAMPLE_SIZE = 16;
const MIN_SIMILARITY = 0.78;
const MAX_SUGGESTIONS = 3;
const CONCURRENCY = 6;

export type PhotoFingerprintCache = Map<string, Float32Array | null>;

/** Chuẩn hoá độ sáng và tương phản để so bố cục giữa bản gốc và bản đã chỉnh. */
function fingerprint(pixels: Uint8ClampedArray): Float32Array | null {
  const values = new Float32Array(pixels.length / 4);
  let total = 0;
  for (let i = 0; i < values.length; i++) {
    const offset = i * 4;
    const luma = 0.2126 * pixels[offset]! + 0.7152 * pixels[offset + 1]! + 0.0722 * pixels[offset + 2]!;
    values[i] = luma;
    total += luma;
  }
  const mean = total / values.length;
  let variance = 0;
  for (let i = 0; i < values.length; i++) {
    const delta = values[i]! - mean;
    values[i] = delta;
    variance += delta * delta;
  }
  if (variance < values.length * 16) return null;
  const magnitude = Math.sqrt(variance);
  return values.map((value) => value / magnitude);
}

async function sampleImage(blob: Blob, signal: AbortSignal): Promise<Float32Array | null> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    signal.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SAMPLE_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    ctx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    return fingerprint(ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadThumbnail(photo: StudioPhoto, cache: PhotoFingerprintCache, signal: AbortSignal) {
  const cached = cache.get(photo.id);
  if (cached !== undefined) return cached;
  if (!photo.thumbUrl) return null;
  const response = await fetch(photo.thumbUrl, { signal, credentials: 'omit' });
  if (!response.ok) return null;
  const result = await sampleImage(await response.blob(), signal);
  cache.set(photo.id, result);
  return result;
}

export async function suggestSimilarPhotos(
  file: File,
  photos: StudioPhoto[],
  cache: PhotoFingerprintCache,
  signal: AbortSignal,
): Promise<string[]> {
  const source = await sampleImage(file, signal);
  if (!source) return [];

  const remaining = photos.values();
  const matches: { id: string; score: number }[] = [];
  const workers = Array.from({ length: Math.min(CONCURRENCY, photos.length) }, async () => {
    for (const photo of remaining) {
      if (signal.aborted) return;
      const compared = await loadThumbnail(photo, cache, signal).catch(() => null);
      if (!compared) continue;
      const score = source.reduce((sum, value, index) => sum + value * compared[index]!, 0);
      if (score >= MIN_SIMILARITY) matches.push({ id: photo.id, score });
    }
  });
  await Promise.all(workers);
  return matches.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, MAX_SUGGESTIONS).map(({ id }) => id);
}

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeHeic } from './heic-preview.js';

const HEIC = readFileSync(new URL('../../../e2e/fixtures/IMG_0001.heic', import.meta.url));

describe('decodeHeic', () => {
  it('event loop vẫn chạy trong lúc giải mã', async () => {
    let ticks = 0;
    const timer = setInterval(() => { ticks += 1; }, 1);
    const { info } = await (await decodeHeic(HEIC)).raw().toBuffer({ resolveWithObject: true });
    clearInterval(timer);
    expect(info.width).toBeGreaterThan(0);
    expect(ticks).toBeGreaterThan(5);
  });

  it('file hỏng báo lỗi và không chặn ảnh kế tiếp', async () => {
    const [broken, truncated, good] = await Promise.allSettled([
      decodeHeic(Buffer.from('không phải ảnh')),
      decodeHeic(HEIC.subarray(0, HEIC.length / 2)),
      decodeHeic(HEIC),
    ]);
    expect([broken.status, truncated.status, good.status]).toEqual(['rejected', 'rejected', 'fulfilled']);
    // Lỗi do file, không phải do thread: finalize trả 422 và không thử lại.
    for (const result of [broken, truncated]) {
      expect((result as PromiseRejectedResult).reason).not.toMatchObject({ name: 'HeicDecoderError' });
    }
  });
});

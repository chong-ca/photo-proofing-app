import { afterEach, describe, expect, it, vi } from 'vitest';
import { readJpeg, shrinkPhoto, withExif } from './shrink-photo';

const segment = (marker: number, body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

/** EXIF tối thiểu: IFD0 chỉ có Orientation. */
function exif(orientation: number, littleEndian = true) {
  const n16 = (v: number) => littleEndian ? [v & 0xff, v >> 8] : [v >> 8, v & 0xff];
  const n32 = (v: number) => littleEndian ? [v, 0, 0, 0] : [0, 0, 0, v];
  return segment(0xe1, [
    ...ascii('Exif'), 0, 0, ...ascii(littleEndian ? 'II' : 'MM'), ...n16(42), ...n32(8),
    ...n16(1), ...n16(0x0112), ...n16(3), ...n32(1), ...n16(orientation), 0, 0, ...n32(0),
  ]);
}

function jpeg(width: number, height: number, app1: number[] = []) {
  return new Uint8Array([
    0xff, 0xd8, ...segment(0xe0, ascii('JFIF\0')), ...app1,
    ...segment(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3]),
    ...segment(0xda, [0]), 1, 2, 3, 0xff, 0xd9,
  ]);
}

const photo = (bytes: Uint8Array<ArrayBuffer>, name = 'IMG_1.JPG', type = 'image/jpeg') => new File([bytes], name, { type, lastModified: 5 });

function stubBrowser(output: Uint8Array<ArrayBuffer> | null = jpeg(3000, 2000)) {
  const close = vi.fn();
  const drawImage = vi.fn();
  const decode = vi.fn(() => Promise.resolve({ width: 6000, height: 4000, close }));
  vi.stubGlobal('createImageBitmap', decode);
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({ drawImage }),
    toBlob: vi.fn((done: (blob: Blob | null) => void) => done(output && new Blob([output], { type: 'image/jpeg' }))),
  };
  vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement);
  return { canvas, close, decode, drawImage };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('readJpeg và withExif', () => {
  it.each([true, false])('đọc kích thước, chuyển EXIF sang ảnh mới và đặt lại chiều xoay (little endian: %s)', (little) => {
    const source = readJpeg(jpeg(6000, 4000, exif(6, little)));
    expect(source).toMatchObject({ width: 6000, height: 4000 });
    const merged = withExif(jpeg(3000, 2000), source!.exif!);
    const result = readJpeg(merged);
    expect(result).toMatchObject({ width: 3000, height: 2000 });
    expect(Array.from(result!.exif!)).toEqual(exif(1, little));
  });

  it('không phải JPEG hoặc file cụt thì trả null', () => {
    expect(readJpeg(new Uint8Array(ascii('photo')))).toBeNull();
    expect(readJpeg(jpeg(6000, 4000).slice(0, 12))).toBeNull();
    expect(readJpeg(new Uint8Array())).toBeNull();
  });
});

describe('shrinkPhoto', () => {
  it('thu cạnh dài về 3000px, giữ tên file và EXIF', async () => {
    const { canvas, close, decode } = stubBrowser();
    const source = photo(jpeg(6000, 4000, exif(1)));
    const result = await shrinkPhoto(source);
    expect(decode).toHaveBeenCalledWith(source, { imageOrientation: 'from-image' });
    expect([canvas.toBlob.mock.calls.length, close.mock.calls.length]).toEqual([1, 1]);
    expect(result).toMatchObject({ name: 'IMG_1.JPG', type: 'image/jpeg', lastModified: 5 });
    expect(readJpeg(new Uint8Array(await result.arrayBuffer()))).toMatchObject({ width: 3000, exif: expect.any(Uint8Array) as Uint8Array });
  });

  it.each([
    ['JPEG đã đủ nhỏ', photo(jpeg(3000, 2000))],
    ['PNG', photo(jpeg(6000, 4000), 'a.png', 'image/png')],
    ['HEIC', photo(jpeg(6000, 4000), 'a.heic', 'image/heic')],
  ])('%s: gửi nguyên file, không giải mã ở máy', async (_, file) => {
    const { decode } = stubBrowser();
    expect(await shrinkPhoto(file)).toBe(file);
    expect(decode).not.toHaveBeenCalled();
  });

  it('chỉ giải mã 2 ảnh cùng lúc, ảnh lỗi vẫn nhường lượt cho ảnh sau', async () => {
    const { decode, close } = stubBrowser();
    let active = 0;
    let peak = 0;
    let calls = 0;
    decode.mockImplementation(async () => {
      const call = ++calls;
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      if (call <= 2) throw new Error('hết bộ nhớ');
      return { width: 6000, height: 4000, close };
    });
    const files = Array.from({ length: 7 }, (_, i) => photo(jpeg(6000, 4000), `${i}.jpg`));
    const results = await Promise.all(files.map(shrinkPhoto));
    expect(peak).toBe(2);
    expect(results.filter((result, i) => result === files[i])).toHaveLength(2);
  });

  it('máy không giải mã hoặc không nén được thì gửi file gốc để server xử lý', async () => {
    const file = photo(jpeg(6000, 4000));
    stubBrowser(null);
    expect(await shrinkPhoto(file)).toBe(file);
    vi.stubGlobal('createImageBitmap', vi.fn(() => Promise.reject(new Error('hết bộ nhớ'))));
    expect(await shrinkPhoto(file)).toBe(file);
  });
});

import { MAX_PHOTO_EDGE, PHOTO_JPEG_QUALITY } from '@trap-anh/shared';

const ORIENTATION_TAG = 0x0112;
// Ảnh 24MP chiếm khoảng 96MB khi giải mã: làm cả lô cùng lúc thì điện thoại hết bộ nhớ.
const SHRINK_CONCURRENCY = 2;

let active = 0;
const waiting: (() => void)[] = [];

interface JpegInfo {
  width: number;
  height: number;
  /** Nguyên khối APP1 EXIF, gồm cả marker và độ dài. */
  exif: Uint8Array | null;
}

/** Đọc header JPEG, không giải mã điểm ảnh. null khi không phải JPEG hoặc header hỏng. */
export function readJpeg(bytes: Uint8Array): JpegInfo | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let exif: Uint8Array | null = null;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) { at += 1; continue; }
    const end = at + 2 + view.getUint16(at + 2);
    if (end > bytes.length) return null;
    // SOF0-SOF15 chứa kích thước, trừ C4, C8, CC là bảng mã.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (end < at + 9) return null;
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7), exif };
    }
    if (marker === 0xe1 && !exif && String.fromCharCode(...bytes.subarray(at + 4, at + 10)) === 'Exif\0\0') exif = bytes.slice(at, end);
    at = end;
  }
  return null;
}

/** Gắn EXIF của ảnh gốc vào JPEG mới. Chiều xoay đặt về 1 vì điểm ảnh mới đã xoay sẵn. */
export function withExif(jpeg: Uint8Array, exif: Uint8Array): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(jpeg.length + exif.length);
  result.set(jpeg.subarray(0, 2));
  result.set(exif, 2);
  result.set(jpeg.subarray(2), 2 + exif.length);

  const tiff = new DataView(result.buffer, 12, exif.length - 10);
  const little = tiff.getUint16(0) === 0x4949;
  const ifd = tiff.getUint32(4, little);
  const count = tiff.getUint16(ifd, little);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (tiff.getUint16(entry, little) === ORIENTATION_TAG) tiff.setUint16(entry + 8, 1, little);
  }
  return result;
}

/**
 * Thu JPEG lớn về cạnh dài MAX_PHOTO_EDGE trước khi upload. PNG, WebP, HEIC và ảnh máy không xử lý được
 * thì gửi nguyên file: server luôn kiểm tra lại và tự thu nhỏ.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  if (file.type !== 'image/jpeg') return file;
  if (active >= SHRINK_CONCURRENCY) await new Promise<void>((resolve) => waiting.push(resolve));
  else active++;
  try {
    const info = readJpeg(new Uint8Array(await file.arrayBuffer()));
    if (!info || Math.max(info.width, info.height) <= MAX_PHOTO_EDGE) return file;
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const canvas = document.createElement('canvas');
    try {
      const scale = MAX_PHOTO_EDGE / Math.max(bitmap.width, bitmap.height);
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext('2d');
      if (!context) return file;
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    } finally {
      bitmap.close();
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', PHOTO_JPEG_QUALITY / 100));
    // Safari giữ bộ nhớ canvas tới khi được dọn rác; thu về 0 để trả ngay khi upload cả trăm ảnh.
    canvas.width = 0;
    canvas.height = 0;
    if (blob?.type !== 'image/jpeg') return file;
    const body = info.exif ? withExif(new Uint8Array(await blob.arrayBuffer()), info.exif) : blob;
    return new File([body], file.name, { type: 'image/jpeg', lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    // Chuyển thẳng lượt cho ảnh đang chờ nên active không đổi.
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

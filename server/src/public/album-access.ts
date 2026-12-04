import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions } from 'express';

export const ACCESS_TTL_SECONDS = 30 * 24 * 60 * 60;
export const CHOOSER_TTL_SECONDS = 365 * 24 * 60 * 60;

// Cookie riêng cho từng album: một trình duyệt mở nhiều album (của nhiều studio) không lẫn phiên.
export const accessCookieName = (albumId: string) => `pa_${albumId}`;
export const chooserCookieName = (albumId: string) => `pc_${albumId}`;

export interface AlbumAccessClaims {
  typ: 'album';
  aid: string;
  /** Dấu vân tay của PIN lúc mở khoá: studio đổi PIN thì phiên cũ hết hiệu lực. */
  pv: string;
}

export function pinFingerprint(pinHash: string): string {
  return createHash('sha256').update(pinHash).digest('hex').slice(0, 16);
}

export function newDeviceToken(): string {
  return randomBytes(32).toString('base64url');
}

// Token 256 bit ngẫu nhiên nên SHA-256 là đủ, không cần hash chậm như mật khẩu.
export function hashDeviceToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function publicCookieOptions(secure: boolean, ttlSeconds: number): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: ttlSeconds * 1000 };
}

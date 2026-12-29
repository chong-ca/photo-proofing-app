import type { CookieOptions } from 'express';

export const SESSION_COOKIE = 'proofing_session';
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const DEMO_SESSION_TTL_SECONDS = 24 * 60 * 60;

export function sessionCookieOptions(secure: boolean, ttlSeconds = SESSION_TTL_SECONDS): CookieOptions {
  return {
    httpOnly: true,
    // Lax: trình duyệt không gửi cookie theo POST từ site khác, chặn CSRF cho mọi API ghi dữ liệu.
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: ttlSeconds * 1000,
  };
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

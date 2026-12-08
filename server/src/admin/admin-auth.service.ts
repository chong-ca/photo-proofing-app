import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { CookieOptions } from 'express';
import type { AdminLoginRequest, AdminUser } from '@proofing/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { getDummyHash, verifySecret } from '../auth/password.js';

// Cookie riêng, không dùng chung với phiên studio: đăng xuất studio không làm mất phiên admin và ngược lại.
export const ADMIN_COOKIE = 'proofing_admin';
// Ngắn hơn phiên studio (7 ngày): tài khoản này sửa được mọi studio.
export const ADMIN_TTL_SECONDS = 12 * 60 * 60;

export function adminCookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: ADMIN_TTL_SECONDS * 1000 };
}

interface AdminClaims {
  sub: string;
  // Cùng secret với phiên studio và token album của khách: typ chặn dùng token loại này cho loại kia.
  typ: 'admin';
}

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(input: AdminLoginRequest): Promise<AdminUser> {
    const admin = await this.prisma.platformAdmin.findUnique({ where: { email: input.email } });
    const ok = await verifySecret(admin?.passwordHash ?? (await getDummyHash()), input.password);
    if (!admin || !ok) throw new UnauthorizedException('Email hoặc mật khẩu không đúng');
    return { id: admin.id, email: admin.email };
  }

  issueToken(admin: AdminUser): Promise<string> {
    const claims: AdminClaims = { sub: admin.id, typ: 'admin' };
    return this.jwt.signAsync(claims);
  }

  /** null khi token sai, hết hạn, không phải token admin, hoặc tài khoản đã bị xoá. */
  async resolveSession(token: string): Promise<AdminUser | null> {
    let claims: AdminClaims;
    try {
      claims = await this.jwt.verifyAsync<AdminClaims>(token, { algorithms: ['HS256'] });
    } catch {
      return null;
    }
    if (claims.typ !== 'admin' || typeof claims.sub !== 'string') return null;
    const admin = await this.prisma.platformAdmin.findUnique({ where: { id: claims.sub } });
    return admin ? { id: admin.id, email: admin.email } : null;
  }
}

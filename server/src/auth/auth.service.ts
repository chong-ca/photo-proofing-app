import { ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'node:crypto';
import { DEFAULT_TAG_PRESETS } from '@trap-anh/shared';
import type { LoginRequest, RegisterRequest, SessionUser } from '@trap-anh/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { findDefaultPlan } from '../admin/default-plan.js';
import { getDummyHash, hashSecret, verifySecret } from './password.js';
import { slugify } from './slug.js';

export interface SessionClaims {
  sub: string;
  // Phân biệt với token truy cập album của khách (cùng secret): không dùng thay cho nhau được.
  typ: 'studio';
  ver?: number;
}

export interface AuthenticatedUser { user: SessionUser; version: number }

const INVALID_LOGIN = 'Email hoặc mật khẩu không đúng';
const SLUG_ATTEMPTS = 5;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(input: RegisterRequest): Promise<AuthenticatedUser> {
    const passwordHash = await hashSecret(input.password);
    const base = slugify(input.studioName);

    for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${randomBytes(2).toString('hex')}`;
      try {
        const user = await this.prisma.$transaction(async (tx) => {
          const plan = await findDefaultPlan(tx);
          const studio = await tx.studio.create({
            data: {
              name: input.studioName,
              slug,
              planId: plan?.id ?? null,
              tagPresets: { create: DEFAULT_TAG_PRESETS.map((label, sortOrder) => ({ label, sortOrder })) },
            },
          });
          return tx.user.create({
            data: { studioId: studio.id, email: input.email, passwordHash, role: 'OWNER' },
            include: { studio: true },
          });
        });
        return { user: toSessionUser(user), version: user.sessionVersion };
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        if (await this.prisma.user.findUnique({ where: { email: input.email } })) {
          throw new ConflictException('Email này đã được đăng ký');
        }
        // Còn lại là trùng slug studio: thử lại với hậu tố ngẫu nhiên.
      }
    }
    throw new ConflictException('Không tạo được địa chỉ studio, vui lòng thử tên khác');
  }

  async login(input: LoginRequest): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      include: { studio: true },
    });
    const ok = await verifySecret(user?.passwordHash ?? (await getDummyHash()), input.password);
    if (!user || !ok) throw new UnauthorizedException(INVALID_LOGIN);
    // Kiểm sau mật khẩu: người không biết mật khẩu không dò được studio nào đang bị khoá.
    if (user.studio.suspendedAt) throw new ForbiddenException('Studio đã bị tạm khoá. Vui lòng liên hệ quản trị viên.');
    return { user: toSessionUser(user), version: user.sessionVersion };
  }

  issueToken(session: AuthenticatedUser): Promise<string> {
    const claims: SessionClaims = { sub: session.user.id, typ: 'studio', ver: session.version };
    return this.jwt.signAsync(claims);
  }

  /** null khi token sai, hết hạn, user đã bị xoá, hoặc studio bị tạm khoá. */
  async resolveSession(token: string): Promise<SessionUser | null> {
    let claims: SessionClaims;
    try {
      claims = await this.jwt.verifyAsync<SessionClaims>(token, { algorithms: ['HS256'] });
    } catch {
      return null;
    }
    if (claims.typ !== 'studio' || typeof claims.sub !== 'string') return null;
    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      include: { studio: true },
    });
    return user && !user.studio.suspendedAt && (claims.ver ?? 0) === user.sessionVersion ? toSessionUser(user) : null;
  }
}

function toSessionUser(user: {
  id: string;
  email: string;
  role: 'OWNER' | 'STAFF';
  studio: { id: string; name: string; slug: string };
}): SessionUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    studio: { id: user.studio.id, name: user.studio.name, slug: user.studio.slug },
  };
}

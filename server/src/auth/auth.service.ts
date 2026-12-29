import { ConflictException, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DEFAULT_TAG_PRESETS } from '@trap-anh/shared';
import type { LoginRequest, RegisterRequest, SessionUser } from '@trap-anh/shared';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { findDefaultPlan } from '../admin/default-plan.js';
import { getDummyHash, hashSecret, verifySecret } from './password.js';
import { DEMO_SESSION_TTL_SECONDS } from './session-cookie.js';
import { slugify } from './slug.js';

export interface SessionClaims {
  sub: string;
  // Phân biệt với token truy cập album của khách (cùng secret): không dùng thay cho nhau được.
  typ: 'studio';
  ver?: number;
  // Hash của token link xem thử đã mở phiên này: đổi token thì phiên cũ không còn khớp.
  demo?: string;
}

export interface AuthenticatedUser { user: SessionUser; version: number }

const INVALID_LOGIN = 'Email hoặc mật khẩu không đúng';
const INVALID_DEMO_LINK = 'Link xem thử không hợp lệ hoặc đã bị thu hồi';
const SLUG_ATTEMPTS = 5;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(ENV) private readonly env: Env,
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

  async loginDemo(token: string): Promise<AuthenticatedUser> {
    const { DEMO_LOGIN_EMAIL: email } = this.env;
    if (!email || !this.matchesDemoToken(sha256(token))) throw new UnauthorizedException(INVALID_DEMO_LINK);
    const user = await this.prisma.user.findUnique({ where: { email }, include: { studio: true } });
    if (!user || user.studio.suspendedAt) throw new UnauthorizedException(INVALID_DEMO_LINK);
    return { user: { ...toSessionUser(user), demo: true }, version: user.sessionVersion };
  }

  issueToken(session: AuthenticatedUser): Promise<string> {
    const claims: SessionClaims = { sub: session.user.id, typ: 'studio', ver: session.version };
    return this.jwt.signAsync(claims);
  }

  issueDemoToken(session: AuthenticatedUser, demoToken: string): Promise<string> {
    const claims: SessionClaims = { sub: session.user.id, typ: 'studio', ver: session.version, demo: sha256(demoToken) };
    return this.jwt.signAsync(claims, { expiresIn: DEMO_SESSION_TTL_SECONDS });
  }

  private matchesDemoToken(hash: string): boolean {
    const { DEMO_LOGIN_TOKEN: expected } = this.env;
    if (!expected) return false;
    const actual = Buffer.from(hash);
    const wanted = Buffer.from(sha256(expected));
    return actual.length === wanted.length && timingSafeEqual(actual, wanted);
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
    const isDemo = claims.demo !== undefined;
    if (isDemo && (typeof claims.demo !== 'string' || !this.matchesDemoToken(claims.demo))) return null;
    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      include: { studio: true },
    });
    if (!user || user.studio.suspendedAt || (claims.ver ?? 0) !== user.sessionVersion) return null;
    return isDemo ? { ...toSessionUser(user), demo: true } : toSessionUser(user);
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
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

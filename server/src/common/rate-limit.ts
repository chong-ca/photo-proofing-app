import { CanActivate, ExecutionContext, HttpException, HttpStatus, Inject, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHmac } from 'node:crypto';
import type { Request, Response } from 'express';
import type { SessionUser } from '@trap-anh/shared';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const MINUTE = 60_000;
export interface RatePolicy { scope: string; max: number; windowMs: number; by?: 'ip' | 'studio' | 'email' }
const RATE_LIMIT = Symbol('rate-limit');
export const RateLimit = (...policies: RatePolicy[]) => SetMetadata(RATE_LIMIT, policies);

@Injectable()
export class RateLimiter {
  private nextCleanup = 0;
  constructor(private readonly prisma: PrismaService, @Inject(ENV) private readonly env: Env) {}

  /** 0 = cho phép. Atomic counter không bị vượt do request đồng thời hoặc nhiều instance. */
  async consume(policy: RatePolicy, identity: string, now = new Date()): Promise<number> {
    const key = createHmac('sha256', this.env.JWT_SECRET).update(`${policy.scope}\0${identity}`).digest('hex');
    const expires = new Date(now.getTime() + policy.windowMs);
    const [row] = await this.prisma.$queryRaw<{ hits: number; expires_at: Date }[]>`
      INSERT INTO request_rate_limit (key, hits, expires_at) VALUES (${key}, 1, ${expires})
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN request_rate_limit.expires_at <= ${now} THEN 1 ELSE LEAST(request_rate_limit.hits + 1, ${policy.max + 1}::int) END,
        expires_at = CASE WHEN request_rate_limit.expires_at <= ${now} THEN ${expires} ELSE request_rate_limit.expires_at END
      RETURNING hits, expires_at`;
    if (now.getTime() >= this.nextCleanup) {
      this.nextCleanup = now.getTime() + 10 * MINUTE;
      await this.prisma.requestRateLimit.deleteMany({ where: { expiresAt: { lt: now } } });
    }
    return row && row.hits > policy.max ? Math.max(1, Math.ceil((row.expires_at.getTime() - now.getTime()) / 1000)) : 0;
  }
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly limiter: RateLimiter) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const policies = this.reflector.get<RatePolicy[]>(RATE_LIMIT, ctx.getHandler()) ?? [];
    if (!policies.length) return true;
    const req = ctx.switchToHttp().getRequest<Request & { sessionUser?: SessionUser; body?: unknown }>();
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    for (const policy of policies) {
      let identity = ip;
      if (policy.by === 'studio') identity = req.sessionUser?.studio.id ?? ip;
      if (policy.by === 'email') {
        const email = (req.body as { email?: unknown } | undefined)?.email;
        if (typeof email !== 'string' || email.length > 254) continue;
        identity = email.trim().toLowerCase();
      }
      const retryAfterSeconds = await this.limiter.consume(policy, identity);
      if (retryAfterSeconds) {
        ctx.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(retryAfterSeconds));
        throw new HttpException({ statusCode: 429, message: 'Thao tác quá nhiều lần. Vui lòng thử lại sau.', retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    return true;
  }
}

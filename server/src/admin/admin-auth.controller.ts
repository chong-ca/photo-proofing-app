import { Body, Controller, Get, HttpCode, Inject, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { adminLoginRequestSchema, type AdminLoginRequest, type AdminUser } from '@trap-anh/shared';
import { ENV, type Env } from '../config/env.js';
import { RateLimit, RateLimitGuard, MINUTE } from '../common/rate-limit.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ADMIN_COOKIE, adminCookieOptions, AdminAuthService } from './admin-auth.service.js';
import { AdminGuard, CurrentAdmin } from './admin.guard.js';

@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    private readonly auth: AdminAuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post('login')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'admin-login-ip', max: 20, windowMs: 15 * MINUTE }, { scope: 'admin-login-email', max: 15, windowMs: 15 * MINUTE, by: 'email' })
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(adminLoginRequestSchema)) body: AdminLoginRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AdminUser> {
    const admin = await this.auth.login(body);
    res.cookie(ADMIN_COOKIE, await this.auth.issueToken(admin), adminCookieOptions(this.secure));
    return admin;
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(ADMIN_COOKIE, adminCookieOptions(this.secure));
  }

  @Get('me')
  @UseGuards(AdminGuard)
  me(@CurrentAdmin() admin: AdminUser): AdminUser {
    return admin;
  }

  private get secure(): boolean {
    return this.env.NODE_ENV === 'production';
  }
}

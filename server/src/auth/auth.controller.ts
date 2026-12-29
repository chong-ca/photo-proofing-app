import { Body, Controller, Get, HttpCode, Inject, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import {
  demoLoginRequestSchema,
  forgotPasswordRequestSchema,
  resetPasswordRequestSchema,
  type DemoLoginRequest,
  type ForgotPasswordRequest,
  type ResetPasswordRequest,
  loginRequestSchema,
  registerRequestSchema,
  type LoginRequest,
  type RegisterRequest,
  type SessionUser,
} from '@trap-anh/shared';
import { ENV, type Env } from '../config/env.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { RateLimit, RateLimitGuard, MINUTE } from '../common/rate-limit.js';
import { PasswordRecoveryService } from './password-recovery.service.js';
import { AuthService, type AuthenticatedUser } from './auth.service.js';
import { CurrentUser, SessionGuard } from './session.guard.js';
import { DEMO_SESSION_TTL_SECONDS, SESSION_COOKIE, sessionCookieOptions } from './session-cookie.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly recovery: PasswordRecoveryService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post('register')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'register-ip', max: 15, windowMs: 60 * MINUTE })
  async register(
    @Body(new ZodValidationPipe(registerRequestSchema)) body: RegisterRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const session = await this.auth.register(body);
    await this.startSession(res, session);
    return session.user;
  }

  @Post('login')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'login-ip', max: 30, windowMs: 15 * MINUTE }, { scope: 'login-email', max: 20, windowMs: 15 * MINUTE, by: 'email' })
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema)) body: LoginRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const session = await this.auth.login(body);
    await this.startSession(res, session);
    return session.user;
  }

  @Post('demo')
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'demo-ip', max: 30, windowMs: 15 * MINUTE })
  @HttpCode(200)
  async demo(
    @Body(new ZodValidationPipe(demoLoginRequestSchema)) body: DemoLoginRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const session = await this.auth.loginDemo(body.token);
    res.cookie(SESSION_COOKIE, await this.auth.issueDemoToken(session, body.token), sessionCookieOptions(this.secure, DEMO_SESSION_TTL_SECONDS));
    return session.user;
  }

  @Post('forgot-password')
  @HttpCode(202)
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'forgot-ip', max: 15, windowMs: 60 * MINUTE })
  forgotPassword(@Body(new ZodValidationPipe(forgotPasswordRequestSchema)) body: ForgotPasswordRequest): Promise<void> {
    return this.recovery.request(body.email);
  }

  @Post('reset-password')
  @HttpCode(204)
  @UseGuards(RateLimitGuard)
  @RateLimit({ scope: 'reset-ip', max: 20, windowMs: 15 * MINUTE })
  async resetPassword(@Body(new ZodValidationPipe(resetPasswordRequestSchema)) body: ResetPasswordRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.recovery.reset(body.token, body.password);
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions(this.secure));
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    // Express 5 tự bỏ qua maxAge/expires khi clearCookie, các option còn lại phải khớp lúc set.
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions(this.secure));
  }

  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentUser() user: SessionUser): SessionUser {
    return user;
  }

  private get secure(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  private async startSession(res: Response, session: AuthenticatedUser): Promise<void> {
    res.cookie(SESSION_COOKIE, await this.auth.issueToken(session), sessionCookieOptions(this.secure));
  }
}

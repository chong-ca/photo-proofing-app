import { Body, Controller, Get, HttpCode, Inject, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import {
  loginRequestSchema,
  registerRequestSchema,
  type LoginRequest,
  type RegisterRequest,
  type SessionUser,
} from '@proofing/shared';
import { ENV, type Env } from '../config/env.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AuthService } from './auth.service.js';
import { CurrentUser, SessionGuard } from './session.guard.js';
import { SESSION_COOKIE, sessionCookieOptions } from './session-cookie.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerRequestSchema)) body: RegisterRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const user = await this.auth.register(body);
    await this.startSession(res, user);
    return user;
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema)) body: LoginRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const user = await this.auth.login(body);
    await this.startSession(res, user);
    return user;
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

  private async startSession(res: Response, user: SessionUser): Promise<void> {
    res.cookie(SESSION_COOKIE, await this.auth.issueToken(user), sessionCookieOptions(this.secure));
  }
}

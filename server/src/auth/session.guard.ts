import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { SessionUser } from '@proofing/shared';
import { AuthService } from './auth.service.js';
import { readCookie, SESSION_COOKIE } from './session-cookie.js';

type RequestWithUser = Request & { sessionUser?: SessionUser };

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    const user = token ? await this.auth.resolveSession(token) : null;
    if (!user) throw new UnauthorizedException('Cần đăng nhập');
    req.sessionUser = user;
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): SessionUser => {
  const user = ctx.switchToHttp().getRequest<RequestWithUser>().sessionUser;
  // Chỉ xảy ra khi quên gắn SessionGuard: lỗi lập trình, không phải lỗi của người dùng.
  if (!user) throw new Error('CurrentUser dùng ở route không có SessionGuard');
  return user;
});

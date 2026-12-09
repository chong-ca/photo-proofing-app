import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AdminUser } from '@trap-anh/shared';
import { readCookie } from '../auth/session-cookie.js';
import { ADMIN_COOKIE, AdminAuthService } from './admin-auth.service.js';

type RequestWithAdmin = Request & { adminUser?: AdminUser };

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly auth: AdminAuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestWithAdmin>();
    const token = readCookie(req.headers.cookie, ADMIN_COOKIE);
    const admin = token ? await this.auth.resolveSession(token) : null;
    if (!admin) throw new UnauthorizedException('Cần đăng nhập');
    req.adminUser = admin;
    return true;
  }
}

export const CurrentAdmin = createParamDecorator((_: unknown, ctx: ExecutionContext): AdminUser => {
  const admin = ctx.switchToHttp().getRequest<RequestWithAdmin>().adminUser;
  // Chỉ xảy ra khi quên gắn AdminGuard: lỗi lập trình, không phải lỗi của người dùng.
  if (!admin) throw new Error('CurrentAdmin dùng ở route không có AdminGuard');
  return admin;
});

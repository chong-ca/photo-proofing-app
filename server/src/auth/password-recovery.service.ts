import { BadRequestException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MINUTE, RateLimiter } from '../common/rate-limit.js';
import { hashSecret } from './password.js';

const TOKEN_TTL = 30 * MINUTE;
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
const INVALID_LINK = 'Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu link mới.';

@Injectable()
export class PasswordRecoveryService {
  private readonly logger = new Logger(PasswordRecoveryService.name);
  constructor(private readonly prisma: PrismaService, private readonly limiter: RateLimiter, @Inject(ENV) private readonly env: Env) {}

  async request(email: string): Promise<void> {
    const { RESEND_API_KEY: apiKey, AUTH_EMAIL_FROM: from, AUTH_EMAIL_ORIGIN: origin } = this.env;
    if (!apiKey || !from || !origin) throw new ServiceUnavailableException('Khôi phục qua email chưa được cấu hình. Vui lòng liên hệ quản trị viên.');
    // Cùng 202 cho mọi địa chỉ, kể cả email không tồn tại hoặc đã đạt giới hạn gửi.
    if (await this.limiter.consume({ scope: 'password-email', max: 3, windowMs: 60 * MINUTE }, email)) return;
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, studio: { select: { suspendedAt: true } } } });
    if (!user || user.studio.suspendedAt) return;
    const token = randomBytes(32).toString('base64url');
    const hash = tokenHash(token);
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordResetHash: hash, passwordResetExpiresAt: new Date(Date.now() + TOKEN_TTL) } });
    // Fragment không được gửi lên server/proxy khi mở link. Không đưa token vào log.
    const link = `${origin}/studio/reset-password#token=${token}`;
    // Không chờ nhà cung cấp email để tránh lộ tài khoản qua thời gian gửi mạng.
    void this.deliver({ apiKey, from, email, link, hash }).catch(() => this.logger.warn('Không gửi được email khôi phục mật khẩu'));
  }

  private async deliver({ apiKey, from, email, link, hash }: { apiKey: string; from: string; email: string; link: string; hash: string }) {
    let sent = false;
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `password-reset/${hash}` },
        body: JSON.stringify({ from, to: [email], subject: 'Đặt lại mật khẩu Tráp Ảnh', text: `Mở link dưới đây để đặt lại mật khẩu (hiệu lực 30 phút, dùng một lần):\n${link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.` }),
        signal: AbortSignal.timeout(8_000),
      });
      sent = response.ok;
      await response.body?.cancel();
    } finally {
      if (!sent) {
        await this.prisma.user.updateMany({ where: { passwordResetHash: hash }, data: { passwordResetHash: null, passwordResetExpiresAt: null } });
        this.logger.warn('Nhà cung cấp email không xác nhận gửi email khôi phục');
      }
    }
  }

  async reset(token: string, password: string): Promise<void> {
    const hash = tokenHash(token);
    // Token hết hạn/không tồn tại không làm tốn Argon2. Kiểm lại ngay trong câu UPDATE để single-use cả khi song song.
    const user = await this.prisma.user.findFirst({ where: { passwordResetHash: hash, passwordResetExpiresAt: { gt: new Date() }, studio: { suspendedAt: null } }, select: { id: true } });
    if (!user) throw new BadRequestException(INVALID_LINK);
    const passwordHash = await hashSecret(password);
    const result = await this.prisma.user.updateMany({
      where: { id: user.id, passwordResetHash: hash, passwordResetExpiresAt: { gt: new Date() }, studio: { suspendedAt: null } },
      data: { passwordHash, passwordResetHash: null, passwordResetExpiresAt: null, sessionVersion: { increment: 1 } },
    });
    if (result.count !== 1) throw new BadRequestException(INVALID_LINK);
  }
}

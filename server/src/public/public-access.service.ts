import { GoneException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Album, Chooser, Studio } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readCookie } from '../auth/session-cookie.js';
import { ENV, type Env } from '../config/env.js';
import {
  accessCookieName,
  chooserCookieName,
  hashDeviceToken,
  pinFingerprint,
  type AlbumAccessClaims,
} from './album-access.js';

export type PublicAlbumRow = Album & { studio: Studio };

export interface PublicContext {
  album: PublicAlbumRow;
  chooser: Chooser | null;
  viewOnly: boolean;
}

@Injectable()
export class PublicAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  get secureCookies(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  /** Album theo link, chưa kiểm tra PIN. DRAFT trả 404 như không tồn tại; hết hạn lưu trữ trả 410. */
  async findAlbum(publicToken: string, now: Date): Promise<PublicAlbumRow> {
    const album = await this.prisma.album.findFirst({
      where: { OR: [{ publicToken }, { viewOnlyToken: publicToken }] },
      include: { studio: true },
    });
    if (!album || album.status === 'DRAFT') throw new NotFoundException('Không tìm thấy album');
    if (album.filesPurgeStartedAt || (album.storageExpiresAt && now >= album.storageExpiresAt)) {
      throw new GoneException('Album đã hết hạn lưu trữ. Vui lòng liên hệ studio.');
    }
    return album;
  }

  /** Album + người chọn hiện tại (nếu có), đã qua kiểm tra PIN. */
  async resolve(publicToken: string, cookieHeader: string | undefined, now: Date): Promise<PublicContext> {
    const album = await this.findAlbum(publicToken, now);
    if (!(await this.hasAccess(album, cookieHeader))) {
      throw new UnauthorizedException({ statusCode: 401, message: 'Album cần PIN để xem', pinRequired: true });
    }
    const viewOnly = publicToken === album.viewOnlyToken;
    const deviceToken = viewOnly ? undefined : readCookie(cookieHeader, chooserCookieName(album.id));
    const chooser = deviceToken
      ? await this.prisma.chooser.findFirst({
          where: { albumId: album.id, deviceTokenHash: hashDeviceToken(deviceToken) },
        })
      : null;
    return { album, chooser, viewOnly };
  }

  requireChooser(ctx: PublicContext): Chooser {
    if (!ctx.chooser) {
      throw new UnauthorizedException({ statusCode: 401, message: 'Cần nhập tên trước', needsName: true });
    }
    return ctx.chooser;
  }

  issueAccessToken(album: Album): Promise<string> {
    if (!album.pinHash) throw new Error('Album không có PIN thì không cần token truy cập');
    const claims: AlbumAccessClaims = { typ: 'album', aid: album.id, pv: pinFingerprint(album.pinHash) };
    return this.jwt.signAsync(claims);
  }

  private async hasAccess(album: Album, cookieHeader: string | undefined): Promise<boolean> {
    if (!album.pinHash) return true;
    const token = readCookie(cookieHeader, accessCookieName(album.id));
    if (!token) return false;
    try {
      const claims = await this.jwt.verifyAsync<Partial<AlbumAccessClaims>>(token, { algorithms: ['HS256'] });
      return claims.typ === 'album' && claims.aid === album.id && claims.pv === pinFingerprint(album.pinHash);
    } catch {
      return false;
    }
  }
}

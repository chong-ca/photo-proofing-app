import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { CoverPosition } from '@trap-anh/shared';
import sharp from 'sharp';
import { coverPosition } from '../albums/photo-urls.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { thumbKey } from '../storage/storage-keys.js';
import { StorageService } from '../storage/storage.service.js';
import type { SharePreview } from '../serve-web.js';
import { PublicAccessService, type PublicAlbumRow } from './public-access.service.js';

const CARD = { width: 1200, height: 630 };

interface ImageSource {
  key: string;
  /** Đổi khi ảnh đổi, gắn vào URL để không dùng lại ảnh cũ trong cache. */
  version: string;
  /** Chỉ có ở ảnh bìa. */
  position?: CoverPosition;
}

/** Nội dung Zalo, Facebook hiện khi link album được gửi đi. */
@Injectable()
export class AlbumShareService {
  constructor(
    private readonly access: PublicAccessService,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** null khi link không mở được album: nháp, hết hạn hoặc sai. */
  async preview(token: string, now: Date): Promise<SharePreview | null> {
    const album = await this.access.findAlbum(token, now).catch((err: unknown) => {
      if (err instanceof HttpException) return null;
      throw err;
    });
    if (!album) return null;
    const { studio } = album;
    const source = await this.imageSource(album);
    return {
      title: album.pinHash ? studio.name : `${album.title} – ${studio.name}`,
      description: token === album.viewOnlyToken
        ? `${studio.name} chia sẻ album ảnh. Mở link để xem.`
        : `${studio.name} gửi bạn album ảnh. Mở link để xem và chọn ảnh.`,
      imagePath: source ? `/api/public/a/${encodeURIComponent(token)}/share.jpg?v=${encodeURIComponent(source.version)}` : null,
    };
  }

  async image(token: string, now: Date): Promise<Buffer> {
    const album = await this.access.findAlbum(token, now);
    const source = await this.imageSource(album);
    if (!source) throw new NotFoundException('Album chưa có ảnh xem trước');
    const bytes = await this.storage.getBytes(source.key);
    return source.position ? coverCard(bytes, source.position) : logoCard(bytes);
  }

  /** Album không PIN dùng ảnh bìa như trang album. Có PIN thì chỉ dùng logo, vì ảnh này ai có link cũng xem được. */
  private async imageSource(album: PublicAlbumRow): Promise<ImageSource | null> {
    if (!album.pinHash) {
      const photoId = album.coverPhotoId ?? (await this.prisma.photo.findFirst({
        where: { albumId: album.id, kind: 'ORIGINAL' },
        orderBy: { fileName: 'asc' },
        select: { id: true },
      }))?.id;
      if (photoId) {
        const position = coverPosition(album);
        return { key: thumbKey(album.id, photoId, 1600), version: `${photoId}-${position.x}-${position.y}`, position };
      }
    }
    const { logoKey } = album.studio;
    return logoKey ? { key: logoKey, version: logoKey.split('/').pop() ?? '' } : null;
  }
}

/** Phóng ảnh vừa đủ phủ khung rồi dịch theo phần dư, giống object-position của ảnh bìa trên web. */
async function coverCard(photo: Buffer, position: CoverPosition): Promise<Buffer> {
  const { data, info } = await sharp(photo).resize(CARD.width, CARD.height, { fit: 'outside' }).toBuffer({ resolveWithObject: true });
  return sharp(data)
    .extract({
      left: Math.round((info.width - CARD.width) * position.x / 100),
      top: Math.round((info.height - CARD.height) * position.y / 100),
      ...CARD,
    })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 82 })
    .toBuffer();
}

async function logoCard(bytes: Buffer): Promise<Buffer> {
  const logo = await sharp(bytes).rotate().resize(720, 380, { fit: 'inside' }).toBuffer();
  return sharp({ create: { ...CARD, channels: 3, background: '#ffffff' } })
    .composite([{ input: logo }])
    .jpeg({ quality: 88 })
    .toBuffer();
}

import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';
import { StorageService } from '../storage/storage.service.js';
import type { SharePreview } from '../serve-web.js';
import { PublicAccessService } from './public-access.service.js';

/** Nội dung Zalo, Facebook hiện khi link album được gửi đi. Không dùng ảnh của khách vì link có thể bị chuyển tiếp. */
@Injectable()
export class AlbumShareService {
  constructor(
    private readonly access: PublicAccessService,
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
    // Đổi logo là đổi key, nên gắn tên file vào URL để không dùng lại ảnh cũ trong cache.
    const version = studio.logoKey?.split('/').pop();
    return {
      title: album.pinHash ? studio.name : `${album.title} – ${studio.name}`,
      description: token === album.viewOnlyToken
        ? `${studio.name} chia sẻ album ảnh. Mở link để xem.`
        : `${studio.name} gửi bạn album ảnh. Mở link để xem và chọn ảnh.`,
      imagePath: version ? `/api/public/a/${encodeURIComponent(token)}/share.jpg?v=${encodeURIComponent(version)}` : null,
    };
  }

  async image(token: string, now: Date): Promise<Buffer> {
    const { studio } = await this.access.findAlbum(token, now);
    if (!studio.logoKey) throw new NotFoundException('Studio chưa có logo');
    const logo = await sharp(await this.storage.getBytes(studio.logoKey)).rotate().resize(720, 380, { fit: 'inside' }).toBuffer();
    return sharp({ create: { width: 1200, height: 630, channels: 3, background: '#ffffff' } })
      .composite([{ input: logo }])
      .jpeg({ quality: 88 })
      .toBuffer();
  }
}

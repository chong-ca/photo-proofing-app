import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { THUMB_WIDTHS, thumbKey } from './storage-keys.js';
import { StorageService } from './storage.service.js';

const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000;
const PAGES_PER_RUN = 10;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ALBUM_OBJECT = new RegExp(`^albums/(${UUID})/(.+)$`);
const THUMBNAIL = new RegExp(`^thumbs/(${UUID})-(?:${THUMB_WIDTHS.join('|')})\\.webp$`);

interface AlbumObject {
  key: string;
  albumId: string;
  managed: boolean;
  thumbnailId: string | undefined;
}

@Injectable()
export class StorageOrphanService {
  private readonly logger = new Logger(StorageOrphanService.name);
  private running = false;
  private continuationToken: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async run(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const cutoff = now.getTime() - ORPHAN_GRACE_MS;
      const orphans: AlbumObject[] = [];
      for (let i = 0; i < PAGES_PER_RUN; i++) {
        const page = await this.storage.listObjects('albums/', this.continuationToken);
        const candidates = page.objects.flatMap(({ key, lastModified }) => {
          if (lastModified.getTime() > cutoff) return [];
          const match = ALBUM_OBJECT.exec(key);
          const albumId = match?.[1];
          const path = match?.[2];
          if (!albumId || !path) return [];
          const thumbnailId = THUMBNAIL.exec(path)?.[1];
          const managed = thumbnailId !== undefined || path.startsWith('originals/') || path.startsWith('edited/') || path.startsWith('covers/');
          return [{ key, albumId, managed, thumbnailId }];
        });
        orphans.push(...await this.findOrphans(candidates));
        this.continuationToken = page.nextToken;
        if (!this.continuationToken) break;
      }
      await this.sweep(orphans);
    } catch (err) {
      // Token có thể hết hiệu lực giữa hai lượt. Lượt kế tiếp duyệt lại từ đầu.
      this.continuationToken = undefined;
      throw err;
    } finally {
      this.running = false;
    }
  }

  private async findOrphans(objects: AlbumObject[]): Promise<AlbumObject[]> {
    if (objects.length === 0) return [];
    const albums = await this.prisma.album.findMany({
      where: { id: { in: [...new Set(objects.map((o) => o.albumId))] } },
      select: { id: true, filesPurgeStartedAt: true, filesPurgedAt: true },
    });
    const byId = new Map(albums.map((a) => [a.id, a]));
    const referenced = await referencedKeys(this.prisma, objects.filter((o) => o.managed && byId.has(o.albumId)));
    return objects.filter((object) => {
      const album = byId.get(object.albumId);
      if (!album || album.filesPurgedAt) return true;
      return !album.filesPurgeStartedAt && object.managed && !referenced.has(object.key);
    });
  }

  private async sweep(orphans: AlbumObject[]): Promise<void> {
    const limit = this.env.STORAGE_ORPHAN_MAX_DELETE;
    if (orphans.length > limit) {
      this.logger.error(
        `Dừng dọn file mồ côi: tìm thấy ${orphans.length} file, vượt STORAGE_ORPHAN_MAX_DELETE=${limit}. `
        + 'Không xoá file nào. Kiểm tra DB có đúng và đủ mới không trước khi nâng ngưỡng.',
      );
      return;
    }
    const byAlbum = new Map<string, AlbumObject[]>();
    for (const object of orphans) {
      const group = byAlbum.get(object.albumId);
      if (group) group.push(object);
      else byAlbum.set(object.albumId, [object]);
    }
    for (const [albumId, group] of byAlbum) {
      try {
        await this.sweepAlbum(albumId, group);
      } catch (err) {
        this.logger.warn(`Không dọn hết file mồ côi của album ${albumId}: ${String(err)}`);
      }
    }
  }

  private async sweepAlbum(albumId: string, objects: AlbumObject[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Finalize giữ FOR SHARE đến khi lưu ảnh xong. Bỏ qua album đang bận và kiểm tra lại DB trước khi xoá.
      const [album] = await tx.$queryRaw<{ started: Date | null; purged: Date | null }[]>`
        SELECT files_purge_started_at AS started, files_purged_at AS purged FROM album
        WHERE id = ${albumId}::uuid FOR NO KEY UPDATE SKIP LOCKED`;
      if (!album && await tx.album.count({ where: { id: albumId } })) return;
      if (album?.started && !album.purged) return;

      const candidates = album && !album.purged ? objects.filter((o) => o.managed) : objects;
      const referenced = album && !album.purged ? await referencedKeys(tx, candidates) : new Set<string>();
      const keys = candidates.filter((o) => !referenced.has(o.key)).map((o) => o.key);
      if (keys.length > 0) await this.storage.deleteKeys(keys, AbortSignal.timeout(15_000));
    }, { timeout: 20_000 });
  }
}

async function referencedKeys(db: Pick<Prisma.TransactionClient, 'photo' | 'album'>, objects: AlbumObject[]): Promise<Set<string>> {
  if (objects.length === 0) return new Set();
  const photos = await db.photo.findMany({
    where: { OR: [
      { storageKey: { in: objects.map((o) => o.key) } },
      { id: { in: objects.flatMap((o) => o.thumbnailId ? [o.thumbnailId] : []) } },
    ] },
    select: { id: true, albumId: true, storageKey: true },
  });
  const keys = new Set(photos.flatMap((p) => [p.storageKey, ...THUMB_WIDTHS.map((width) => thumbKey(p.albumId, p.id, width))]));
  const coverObjects = objects.filter((o) => o.key.startsWith(`albums/${o.albumId}/covers/`));
  if (coverObjects.length > 0) {
    const albums = await db.album.findMany({
      where: { id: { in: coverObjects.map((o) => o.albumId) } },
      select: { coverKey: true },
    });
    for (const album of albums) {
      if (album.coverKey) keys.add(album.coverKey);
    }
  }
  return keys;
}

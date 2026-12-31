import type { INestApplicationContext } from '@nestjs/common';
import { AlbumEmailWorker } from './album-email/album-email-worker.service.js';
import { DriveImportService } from './albums/drive-import.service.js';
import { StoragePurgeService } from './storage/storage-purge.service.js';

export function startBackgroundJobs(app: INestApplicationContext, driveOptions?: { idlePollMs: number }): void {
  app.get(StoragePurgeService).start();
  app.get(DriveImportService).start(driveOptions);
  app.get(AlbumEmailWorker).start();
}

import { Global, Module } from '@nestjs/common';
import { StorageOrphanService } from './storage-orphan.service.js';
import { StoragePurgeService } from './storage-purge.service.js';
import { StorageService } from './storage.service.js';

@Global()
@Module({
  providers: [StorageService, StoragePurgeService, StorageOrphanService],
  exports: [StorageService, StoragePurgeService, StorageOrphanService],
})
export class StorageModule {}

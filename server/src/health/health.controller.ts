import { Controller, Get, Header, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import type { HealthResponse } from '@trap-anh/shared';
import { APP_VERSION } from '../app-version.js';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  get(): HealthResponse {
    return { status: 'ok', version: APP_VERSION, time: new Date().toISOString() };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async ready(@Res({ passthrough: true }) res: Response) {
    const check = async (operation: Promise<unknown>) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([operation, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 5_000); })]);
        return 'ok' as const;
      } catch { return 'unavailable' as const; }
      finally { clearTimeout(timer); }
    };
    const [database, storage] = await Promise.all([check(this.prisma.$queryRaw`SELECT 1`), check(this.storage.checkAvailability())]);
    const ready = database === 'ok' && storage === 'ok';
    res.status(ready ? 200 : 503);
    return { status: ready ? 'ok' : 'unavailable', database, storage };
  }
}

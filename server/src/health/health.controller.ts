import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from '@trap-anh/shared';
import { APP_VERSION } from '../app-version.js';

@Controller('health')
export class HealthController {
  @Get()
  get(): HealthResponse {
    return { status: 'ok', version: APP_VERSION, time: new Date().toISOString() };
  }
}

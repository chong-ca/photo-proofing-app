import { Global, Module } from '@nestjs/common';
import { RateLimiter, RateLimitGuard } from './rate-limit.js';

@Global()
@Module({ providers: [RateLimiter, RateLimitGuard], exports: [RateLimiter, RateLimitGuard] })
export class RateLimitModule {}

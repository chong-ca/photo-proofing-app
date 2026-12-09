import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AdminBillingController, StudioBillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';

@Module({
  imports: [AuthModule, AdminModule],
  controllers: [StudioBillingController, AdminBillingController],
  providers: [BillingService],
})
export class BillingModule {}

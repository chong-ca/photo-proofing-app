import { Body, Controller, ForbiddenException, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import {
  bankTransferSettingsSchema, createTransferRequestSchema, reviewTransferRequestSchema,
  type AdminUser, type BankTransferSettings, type CreateTransferRequest, type ReviewTransferRequest, type SessionUser,
} from '@trap-anh/shared';
import { z } from 'zod';
import { AdminGuard, CurrentAdmin } from '../admin/admin.guard.js';
import { CurrentUser, SessionGuard } from '../auth/session.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { BillingService } from './billing.service.js';

@Controller('studio/billing')
@UseGuards(SessionGuard)
export class StudioBillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  summary(@CurrentUser() user: SessionUser) {
    return this.billing.summary(ownerStudio(user));
  }

  @Post('orders')
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createTransferRequestSchema)) input: CreateTransferRequest,
  ) {
    return this.billing.createOrder(ownerStudio(user), input);
  }
}

@Controller('admin/payments')
@UseGuards(AdminGuard)
export class AdminBillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  list() {
    return this.billing.listOrders();
  }

  @Get('settings')
  async settings() {
    return { bank: await this.billing.getSettings() };
  }

  @Put('settings')
  saveSettings(@Body(new ZodValidationPipe(bankTransferSettingsSchema)) input: BankTransferSettings) {
    return this.billing.saveSettings(input);
  }

  @Put(':id/review')
  review(
    @CurrentAdmin() admin: AdminUser,
    @Param('id', new ZodValidationPipe(z.uuid('Mã giao dịch không hợp lệ'))) id: string,
    @Body(new ZodValidationPipe(reviewTransferRequestSchema)) input: ReviewTransferRequest,
  ) {
    return this.billing.reviewOrder(id, input, admin.email);
  }
}

function ownerStudio(user: SessionUser): string {
  if (user.role !== 'OWNER') throw new ForbiddenException('Chỉ chủ studio mới được quản lý thanh toán');
  return user.studio.id;
}

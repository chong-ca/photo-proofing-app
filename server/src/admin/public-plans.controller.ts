import { Controller, Get } from '@nestjs/common';
import type { PublicPlan } from '@trap-anh/shared';
import { PlansService } from './plans.service.js';

/** Bảng giá trên trang giới thiệu: không cần đăng nhập, chỉ trả gói đang bật. */
@Controller('public/plans')
export class PublicPlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  list(): Promise<PublicPlan[]> {
    return this.plans.listPublic();
  }
}

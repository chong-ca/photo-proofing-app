import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import {
  createPlanRequestSchema,
  updateAdminStudioRequestSchema,
  updatePlanRequestSchema,
  type AdminOverview,
  type AdminStudio,
  type Plan,
} from '@proofing/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AdminGuard } from './admin.guard.js';
import { AdminStudiosService } from './admin-studios.service.js';
import { PlansService } from './plans.service.js';

const uuid = new ZodValidationPipe(z.uuid('Id không hợp lệ'));

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    private readonly studios: AdminStudiosService,
    private readonly plans: PlansService,
  ) {}

  @Get('overview')
  overview(): Promise<AdminOverview> {
    return this.studios.overview(new Date());
  }

  @Get('studios')
  listStudios(): Promise<AdminStudio[]> {
    return this.studios.list(new Date());
  }

  @Patch('studios/:studioId')
  updateStudio(
    @Param('studioId', uuid) studioId: string,
    @Body(new ZodValidationPipe(updateAdminStudioRequestSchema)) body: z.output<typeof updateAdminStudioRequestSchema>,
  ): Promise<AdminStudio> {
    return this.studios.update(studioId, body, new Date());
  }

  @Get('plans')
  listPlans(): Promise<Plan[]> {
    return this.plans.list();
  }

  @Post('plans')
  createPlan(
    @Body(new ZodValidationPipe(createPlanRequestSchema)) body: z.output<typeof createPlanRequestSchema>,
  ): Promise<Plan> {
    return this.plans.create(body);
  }

  @Patch('plans/:planId')
  updatePlan(
    @Param('planId', uuid) planId: string,
    @Body(new ZodValidationPipe(updatePlanRequestSchema)) body: z.output<typeof updatePlanRequestSchema>,
  ): Promise<Plan> {
    return this.plans.update(planId, body);
  }

  @Delete('plans/:planId')
  @HttpCode(204)
  removePlan(@Param('planId', uuid) planId: string): Promise<void> {
    return this.plans.remove(planId);
  }
}

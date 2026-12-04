import { Body, Controller, Get, Patch, Put, UseGuards } from '@nestjs/common';
import type { z } from 'zod';
import {
  tagPresetsSchema,
  updateStudioRequestSchema,
  type SessionUser,
  type StudioSettings,
  type TagPresets,
} from '@proofing/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { CurrentUser, SessionGuard } from '../auth/session.guard.js';
import { StudioService } from './studio.service.js';

@Controller('studio')
@UseGuards(SessionGuard)
export class StudioController {
  constructor(private readonly studio: StudioService) {}

  @Get()
  settings(@CurrentUser() user: SessionUser): Promise<StudioSettings> {
    return this.studio.settings(user.studio.id);
  }

  @Patch()
  update(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(updateStudioRequestSchema)) body: z.output<typeof updateStudioRequestSchema>,
  ): Promise<StudioSettings> {
    return this.studio.update(user.studio.id, body);
  }

  @Get('tag-presets')
  tagPresets(@CurrentUser() user: SessionUser): Promise<TagPresets> {
    return this.studio.tagPresets(user.studio.id);
  }

  @Put('tag-presets')
  replaceTagPresets(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(tagPresetsSchema)) body: TagPresets,
  ): Promise<TagPresets> {
    return this.studio.replaceTagPresets(user.studio.id, body.labels);
  }
}

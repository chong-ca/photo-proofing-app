import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Put, UseGuards } from '@nestjs/common';
import type { z } from 'zod';
import {
  presignLogoRequestSchema,
  setLogoRequestSchema,
  tagPresetsSchema,
  updateStudioRequestSchema,
  type PresignLogoResponse,
  type SessionUser,
  type StudioSettings,
  type TagPresets,
} from '@trap-anh/shared';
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

  @Post('logo/upload')
  @HttpCode(200)
  presignLogo(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(presignLogoRequestSchema)) body: z.output<typeof presignLogoRequestSchema>,
  ): Promise<PresignLogoResponse> {
    return this.studio.presignLogo(user.studio.id, body);
  }

  @Put('logo')
  setLogo(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(setLogoRequestSchema)) body: z.output<typeof setLogoRequestSchema>,
  ): Promise<StudioSettings> {
    return this.studio.setLogo(user.studio.id, body.key);
  }

  @Delete('logo')
  removeLogo(@CurrentUser() user: SessionUser): Promise<StudioSettings> {
    return this.studio.removeLogo(user.studio.id);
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

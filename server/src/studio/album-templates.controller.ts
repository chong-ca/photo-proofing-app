import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { albumTemplateInputSchema, type AlbumTemplate, type AlbumTemplateInput, type SessionUser } from '@trap-anh/shared';
import { CurrentUser, SessionGuard } from '../auth/session.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AlbumTemplatesService } from './album-templates.service.js';

@Controller('studio/album-templates')
@UseGuards(SessionGuard)
export class AlbumTemplatesController {
  constructor(private readonly templates: AlbumTemplatesService) {}

  @Get()
  list(@CurrentUser() user: SessionUser): Promise<AlbumTemplate[]> {
    return this.templates.list(user.studio.id);
  }

  @Post()
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(albumTemplateInputSchema)) input: AlbumTemplateInput,
  ): Promise<AlbumTemplate> {
    return this.templates.create(user.studio.id, input);
  }

  @Put(':id')
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(albumTemplateInputSchema)) input: AlbumTemplateInput,
  ): Promise<AlbumTemplate> {
    return this.templates.update(user.studio.id, id, input);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.templates.remove(user.studio.id, id);
  }
}

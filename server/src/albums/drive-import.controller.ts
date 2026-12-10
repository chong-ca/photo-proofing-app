import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { driveImportRequestSchema, type DriveImportRequest, type SessionUser } from '@trap-anh/shared';
import { z } from 'zod';
import { CurrentUser, SessionGuard } from '../auth/session.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { DriveImportService } from './drive-import.service.js';

const uuid = new ZodValidationPipe(z.uuid('Id không hợp lệ'));

@Controller('albums/:albumId/drive-imports')
@UseGuards(SessionGuard)
export class DriveImportController {
  constructor(private readonly imports: DriveImportService) {}

  @Get()
  status(@CurrentUser() user: SessionUser, @Param('albumId', uuid) albumId: string) {
    return this.imports.status(user.studio.id, albumId);
  }

  @Post('preview')
  @HttpCode(200)
  preview(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Body(new ZodValidationPipe(driveImportRequestSchema)) body: DriveImportRequest,
  ) {
    return this.imports.preview(user.studio.id, albumId, body);
  }

  @Post(':id/confirm')
  @HttpCode(202)
  confirm(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Param('id', uuid) id: string,
  ) {
    return this.imports.confirm(user.studio.id, albumId, id);
  }
}

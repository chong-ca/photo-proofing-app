import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import {
  notificationCursorSchema,
  readNotificationSchema,
  type NotificationCursor,
  type ReadNotification,
  type SessionUser,
  type StudioNotifications,
} from '@trap-anh/shared';
import { CurrentUser, SessionGuard } from '../auth/session.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { StudioNotificationsService } from './studio-notifications.service.js';

@Controller('studio/notifications')
@UseGuards(SessionGuard)
export class StudioNotificationsController {
  constructor(private readonly notifications: StudioNotificationsService) {}

  @Get()
  list(
    @CurrentUser() user: SessionUser,
    @Query(new ZodValidationPipe(notificationCursorSchema.partial())) query: Partial<NotificationCursor>,
  ): Promise<StudioNotifications> {
    const cursor = query.before && query.key ? { before: query.before, key: query.key } : undefined;
    return this.notifications.list(user, cursor);
  }

  @Post('read')
  @HttpCode(204)
  read(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(readNotificationSchema)) item: ReadNotification,
  ): Promise<void> {
    return this.notifications.markRead(user, item);
  }

  @Post('read-all')
  @HttpCode(204)
  readAll(@CurrentUser() user: SessionUser): Promise<void> {
    return this.notifications.markRead(user);
  }
}

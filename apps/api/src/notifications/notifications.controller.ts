import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { notificationPreferencesSchema, Role, type NotificationPreferencesDto } from '@roadaid/shared';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.CUSTOMER, Role.PROVIDER)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.notifications.list(userId);
  }

  /** Whether this user gets RoadAid news and offers by push (opt-in, off by default). */
  @Get('preferences')
  preferences(@CurrentUser('id') userId: string) {
    return this.notifications.preferences(userId);
  }

  @Put('preferences')
  setPreferences(@CurrentUser('id') userId: string, @Body(new ZodValidationPipe(notificationPreferencesSchema)) dto: NotificationPreferencesDto) {
    return this.notifications.setPreferences(userId, dto.marketing);
  }

  @Post('read-all')
  markAllRead(@CurrentUser('id') userId: string) {
    return this.notifications.markAllRead(userId);
  }

  @Post(':id/read')
  markRead(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.notifications.markRead(userId, id);
  }
}

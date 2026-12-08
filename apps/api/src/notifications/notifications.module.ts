import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { NewslettersService } from './newsletters.service';
@Module({ controllers: [NotificationsController], providers: [NotificationsService, NewslettersService], exports: [NotificationsService, NewslettersService] })
export class NotificationsModule {}

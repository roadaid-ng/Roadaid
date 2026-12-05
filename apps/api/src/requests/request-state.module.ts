import { Module } from '@nestjs/common';
import { RequestStateService } from './request-state.service';
import { NotificationsModule } from '../notifications/notifications.module';
@Module({ imports: [NotificationsModule], providers: [RequestStateService], exports: [RequestStateService] })
export class RequestStateModule {}

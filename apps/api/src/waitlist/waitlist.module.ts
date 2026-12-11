import { Module } from '@nestjs/common';
import { AdminWaitlistController, PublicWaitlistController } from './waitlist.controller';
import { WaitlistService } from './waitlist.service';

@Module({ controllers: [PublicWaitlistController, AdminWaitlistController], providers: [WaitlistService] })
export class WaitlistModule {}

import { Module } from '@nestjs/common';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';
import { ProviderReviewService } from './provider-review.service';
import { DispatchModule } from '../dispatch/dispatch.module';
import { RequestStateModule } from '../requests/request-state.module';
import { PaymentsModule } from '../payments/payments.module';
import { WalletModule } from '../wallet/wallet.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [DispatchModule, RequestStateModule, PaymentsModule, WalletModule, NotificationsModule],
  controllers: [AdminController, AdminUsersController],
  providers: [AdminService, ProviderReviewService, AdminUsersService],
  exports: [AdminService],
})
export class AdminModule {}

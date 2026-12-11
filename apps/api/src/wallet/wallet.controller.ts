import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { WalletService } from './wallet.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '@roadaid/shared';
@Controller('provider') @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.PROVIDER)
export class WalletController {
  constructor(private readonly service: WalletService) {}
  @Get('wallet') wallet(@CurrentUser('id') id: string) { return this.service.wallet(id); }
  @Get('earnings') earnings(@CurrentUser('id') id: string) { return this.service.earnings(id); }
  // RoadAid does not pay providers (client decision 11 Dec 2026): providers keep the cash and pay RoadAid its
  // commission. There is no payout request or bank-account route; past payouts stay readable.
  @Get('payouts') payouts(@CurrentUser('id') id: string) { return this.service.payouts(id); }
}

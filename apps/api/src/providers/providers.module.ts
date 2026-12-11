import { Module } from '@nestjs/common';
import { ProvidersService } from './providers.service';
import { ProvidersController } from './providers.controller';
import { WalletModule } from '../wallet/wallet.module';
import { MapsModule } from '../maps/maps.module';
import { DispatchModule } from '../dispatch/dispatch.module';

@Module({
  imports: [WalletModule, MapsModule, DispatchModule],
  controllers: [ProvidersController],
  providers: [ProvidersService],
  exports: [ProvidersService],
})
export class ProvidersModule {}

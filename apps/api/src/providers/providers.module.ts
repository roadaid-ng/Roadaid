import { Module } from '@nestjs/common';
import { ProvidersService } from './providers.service';
import { ProvidersController } from './providers.controller';
import { WalletModule } from '../wallet/wallet.module';
import { MapsModule } from '../maps/maps.module';

@Module({
  imports: [WalletModule, MapsModule],
  controllers: [ProvidersController],
  providers: [ProvidersService],
  exports: [ProvidersService],
})
export class ProvidersModule {}

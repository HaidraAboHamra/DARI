import { Module } from '@nestjs/common';
import { LoyaltyModule } from '../loyalty/loyalty.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { WalletModule } from '../wallet/wallet.module';
import { AdminRidesController, DriverController, RidesController } from './rides.controller';
import { RidesService } from './rides.service';

/** Dari GO rides (docs/SUPER_APP.md §2). Money moves only through the wallet ledger. */
@Module({
  imports: [WalletModule, NotificationsModule, LoyaltyModule],
  controllers: [RidesController, DriverController, AdminRidesController],
  providers: [RidesService],
  exports: [RidesService],
})
export class RidesModule {}

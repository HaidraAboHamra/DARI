import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory/directory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { WalletModule } from '../wallet/wallet.module';
import { AdminGrowthController, GrowthController } from './growth.controller';
import { PromosService } from './promos.service';
import { WithdrawalsService } from './withdrawals.service';

/** Phase 5 (docs/SUPER_APP.md): withdrawals, referrals and promo banners. */
@Module({
  imports: [WalletModule, DirectoryModule, NotificationsModule],
  controllers: [GrowthController, AdminGrowthController],
  providers: [WithdrawalsService, PromosService],
})
export class GrowthModule {}

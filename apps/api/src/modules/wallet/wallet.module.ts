import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { ErrandMoneyService } from './errand-money.service';
import { LedgerService } from './ledger.service';
import { OrderMoneyService } from './order-money.service';
import { ReferralService } from './referral.service';
import { AdminWalletController, WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

/** Dari Pay (docs/SUPER_APP.md §1). Other modules post money through LedgerService. */
@Module({
  imports: [NotificationsModule],
  controllers: [WalletController, AdminWalletController],
  providers: [LedgerService, WalletService, OrderMoneyService, ErrandMoneyService, ReferralService],
  exports: [LedgerService, WalletService, OrderMoneyService, ErrandMoneyService, ReferralService],
})
export class WalletModule {}

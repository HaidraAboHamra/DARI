import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { LedgerService } from './ledger.service';
import { OrderMoneyService } from './order-money.service';
import { AdminWalletController, WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

/** Dari Pay (docs/SUPER_APP.md §1). Other modules post money through LedgerService. */
@Module({
  imports: [NotificationsModule],
  controllers: [WalletController, AdminWalletController],
  providers: [LedgerService, WalletService, OrderMoneyService],
  exports: [LedgerService, WalletService, OrderMoneyService],
})
export class WalletModule {}

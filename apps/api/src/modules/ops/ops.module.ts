import { Module } from '@nestjs/common';
import { DeliveryModule } from '../delivery/delivery.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrdersModule } from '../orders/orders.module';
import { WalletModule } from '../wallet/wallet.module';
import { AdminOrdersService } from './admin-orders.service';
import { CustomersService } from './customers.service';
import { LiveService } from './live.service';
import { AdminOpsController, SupportController } from './ops.controller';
import { OverviewService } from './overview.service';
import { ReportsService } from './reports.service';
import { SupportService } from './support.service';

@Module({
  imports: [OrdersModule, DeliveryModule, WalletModule, NotificationsModule],
  controllers: [AdminOpsController, SupportController],
  providers: [OverviewService, LiveService, AdminOrdersService, CustomersService, SupportService, ReportsService],
})
export class OpsModule {}

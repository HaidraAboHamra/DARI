import { Module } from '@nestjs/common';
import { LoyaltyModule } from '../loyalty/loyalty.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrdersModule } from '../orders/orders.module';
import { WalletModule } from '../wallet/wallet.module';
import { AdminDeliveryController } from './admin-delivery.controller';
import { CourierController } from './courier.controller';
import { CouriersService } from './couriers.service';
import { DeliveryController, OrderTrackingController } from './delivery.controller';
import { DeliveryService } from './delivery.service';
import { DispatchService } from './dispatch.service';

/** Depends on Orders (one direction). Orders reaches Delivery only via outbox events. */
@Module({
  imports: [OrdersModule, WalletModule, NotificationsModule, LoyaltyModule],
  controllers: [DeliveryController, OrderTrackingController, CourierController, AdminDeliveryController],
  providers: [DeliveryService, DispatchService, CouriersService],
  exports: [DeliveryService, DispatchService, CouriersService],
})
export class DeliveryModule {}

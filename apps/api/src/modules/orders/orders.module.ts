import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { InventoryModule } from '../inventory/inventory.module';
import { LoyaltyModule } from '../loyalty/loyalty.module';
import { MarketingModule } from '../marketing/marketing.module';
import { WalletModule } from '../wallet/wallet.module';
import { OrderDeliveryService } from './order-delivery.service';
import { OrderPricingService } from './order-pricing.service';
import { OrdersController } from './orders.controller';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

@Module({
  imports: [CatalogModule, MarketingModule, InventoryModule, WalletModule, LoyaltyModule],
  controllers: [OrdersController],
  providers: [OrdersService, OrdersRepository, OrderDeliveryService, OrderPricingService],
  exports: [OrdersService, OrderDeliveryService],
})
export class OrdersModule {}

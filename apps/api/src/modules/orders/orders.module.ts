import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MarketingModule } from '../marketing/marketing.module';
import { WalletModule } from '../wallet/wallet.module';
import { OrderDeliveryService } from './order-delivery.service';
import { OrdersController } from './orders.controller';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

@Module({
  imports: [CatalogModule, MarketingModule, InventoryModule, WalletModule],
  controllers: [OrdersController],
  providers: [OrdersService, OrdersRepository, OrderDeliveryService],
  exports: [OrdersService, OrderDeliveryService],
})
export class OrdersModule {}

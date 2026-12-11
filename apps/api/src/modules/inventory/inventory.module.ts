import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { DirectoryModule } from '../directory/directory.module';
import { ErpModule } from '../erp/erp.module';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { OrderStockService } from './order-stock.service';
import { StockService } from './stock.service';

/** StockService is exported for POS and online-order sales. */
@Module({
  imports: [DirectoryModule, ErpModule, CatalogModule],
  controllers: [InventoryController],
  providers: [StockService, InventoryService, OrderStockService],
  exports: [StockService, InventoryService, OrderStockService],
})
export class InventoryModule {}

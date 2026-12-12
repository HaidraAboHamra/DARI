import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory/directory.module';
import { ErpModule } from '../erp/erp.module';
import { InventoryModule } from '../inventory/inventory.module';
import { TodayController } from './today.controller';
import { TodayService } from './today.service';

/** Merchant back office read models that span several modules (the «today» home). */
@Module({
  imports: [DirectoryModule, ErpModule, InventoryModule],
  controllers: [TodayController],
  providers: [TodayService],
})
export class BackofficeModule {}

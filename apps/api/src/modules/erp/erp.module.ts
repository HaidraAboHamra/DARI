import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory/directory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { BooksService } from './books.service';
import { ErpController } from './erp.controller';
import { ErpService } from './erp.service';

/** Merchant ERP core. BooksService is exported: inventory, purchases and POS post through it. */
@Module({
  imports: [DirectoryModule, NotificationsModule],
  controllers: [ErpController],
  providers: [BooksService, ErpService],
  exports: [BooksService, ErpService],
})
export class ErpModule {}

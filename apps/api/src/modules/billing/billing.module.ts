import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory/directory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TeamModule } from '../team/team.module';
import { AdminBillingController, MerchantBillingController } from './billing.controller';
import { BillingAnalyticsService } from './billing-analytics.service';
import { BillingService } from './billing.service';
import { CatalogService } from './catalog.service';

@Module({
  imports: [DirectoryModule, TeamModule, NotificationsModule],
  controllers: [MerchantBillingController, AdminBillingController],
  providers: [BillingService, CatalogService, BillingAnalyticsService],
  exports: [BillingService, CatalogService],
})
export class BillingModule {}

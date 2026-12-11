import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory/directory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TeamModule } from '../team/team.module';
import { AdminBillingController, MerchantBillingController } from './billing.controller';
import { BillingService } from './billing.service';

@Module({
  imports: [DirectoryModule, TeamModule, NotificationsModule],
  controllers: [MerchantBillingController, AdminBillingController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}

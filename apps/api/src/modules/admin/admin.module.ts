import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { BillingModule } from '../billing/billing.module';
import { DeliveryModule } from '../delivery/delivery.module';
import { TeamModule } from '../team/team.module';
import { AdminConsoleService } from './admin-console.service';

@Module({ imports: [BillingModule, DeliveryModule, TeamModule], controllers: [AdminController], providers: [AdminService, AdminConsoleService] })
export class AdminModule {}

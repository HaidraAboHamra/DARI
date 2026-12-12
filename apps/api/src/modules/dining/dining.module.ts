import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PosModule } from '../pos/pos.module';
import { DiningController, TableQrController } from './dining.controller';
import { DiningService } from './dining.service';

@Module({ imports: [PosModule, NotificationsModule], controllers: [DiningController, TableQrController], providers: [DiningService] })
export class DiningModule {}

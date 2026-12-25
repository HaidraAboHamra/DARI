import { Module } from '@nestjs/common';
import { MapModule } from '../map/map.module';
import { MediaModule } from '../media/media.module';
import { GuideAdminController } from './guide-admin.controller';
import { GuideAdminService } from './guide-admin.service';
import { GuideController } from './guide.controller';
import { GuideService } from './guide.service';

@Module({ imports: [MapModule, MediaModule], controllers: [GuideController, GuideAdminController], providers: [GuideService, GuideAdminService] })
export class GuideModule {}

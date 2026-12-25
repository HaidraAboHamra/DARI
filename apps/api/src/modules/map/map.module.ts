import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { MapController } from './map.controller';
import { MapService } from './map.service';
import { PlacesAdminController } from './places-admin.controller';
import { PlacesAdminService } from './places-admin.service';
import { PlacesService } from './places.service';
import { SuggestionsController } from './suggestions.controller';
import { SuggestionsService } from './suggestions.service';

@Module({
  imports: [MediaModule, NotificationsModule],
  controllers: [SuggestionsController, PlacesAdminController, MapController],
  providers: [MapService, PlacesService, PlacesAdminService, SuggestionsService],
  exports: [PlacesAdminService],
})
export class MapModule {}

import { Module } from '@nestjs/common';
import { MapController } from './map.controller';
import { MapService } from './map.service';
import { PlacesService } from './places.service';

@Module({ controllers: [MapController], providers: [MapService, PlacesService] })
export class MapModule {}

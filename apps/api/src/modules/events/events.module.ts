import { Module } from '@nestjs/common';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { EventSeatsController, LayoutsController } from './seating.controller';
import { SeatingService } from './seating.service';

@Module({ controllers: [EventsController, LayoutsController, EventSeatsController], providers: [EventsService, SeatingService] })
export class EventsModule {}

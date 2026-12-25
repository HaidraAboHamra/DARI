import { Controller, Get, Query } from '@nestjs/common';
import type { MapLayers, PlacesSync } from '@dari/contracts';
import { z } from 'zod';
import { Public } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { MapService } from './map.service';
import { PlacesService } from './places.service';

const layersQuery = z.object({ city: z.string().trim().min(2).max(60) });
const syncQuery = layersQuery.extend({ since: z.iso.datetime({ offset: true }).optional() });

@Public()
@Controller({ path: 'map', version: '1' })
export class MapController {
  constructor(
    private readonly map: MapService,
    private readonly places: PlacesService,
  ) {}

  /** Everything positioned in the city (businesses, events, listings, news) for the live map. */
  @Get('layers')
  layers(@Query(zod(layersQuery)) q: z.infer<typeof layersQuery>): Promise<MapLayers> {
    return this.map.layers(q.city);
  }

  /** Map layers and published places: a full copy, or only the changes after `since` (offline replicas). */
  @Get('places')
  sync(@Query(zod(syncQuery)) q: z.infer<typeof syncQuery>): Promise<PlacesSync> {
    return this.places.sync(q.city, q.since);
  }
}

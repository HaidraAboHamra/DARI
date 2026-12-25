import { Inject, Injectable } from '@nestjs/common';
import type { CityPlace, MapLayerInfo, PlacesSync } from '@dari/contracts';
import { and, asc, eq, gte, isNull } from 'drizzle-orm';
import { DB_READ, type Database } from '../../infrastructure/database/database.module';
import { mapLayers, places } from '../../infrastructure/database/schema';
import { CacheService } from '../../infrastructure/redis/cache.service';
import { CitiesService } from '../cities/cities.service';

const TTL_SECONDS = 30;
/** Rows committed around the previous sync are sent again rather than risk missing one. */
const OVERLAP_MS = 60_000;

type PlaceRow = typeof places.$inferSelect;

@Injectable()
export class PlacesService {
  constructor(
    @Inject(DB_READ) private readonly db: Database,
    private readonly cities: CitiesService,
    private readonly cache: CacheService,
  ) {}

  async sync(citySlug: string, since?: string): Promise<PlacesSync> {
    const city = await this.cities.getBySlug(citySlug);
    if (since) return this.changes(city.id, city.timezone, new Date(since));
    return this.cache.getOrSet(`map:places:${city.id}`, TTL_SECONDS, () => this.fullCopy(city.id, city.timezone));
  }

  private async fullCopy(cityId: string, timeZone: string): Promise<PlacesSync> {
    const cursor = new Date().toISOString();
    const [layers, rows] = await Promise.all([
      this.layers(),
      this.db
        .select({ p: places, layer: mapLayers.slug })
        .from(places)
        .innerJoin(mapLayers, eq(mapLayers.id, places.layerId))
        .where(and(eq(places.cityId, cityId), eq(places.status, 'published'), isNull(places.deletedAt), eq(mapLayers.isActive, true)))
        .orderBy(asc(places.name)),
    ]);
    return { full: true, cursor, timeZone, layers, places: rows.map((r) => toPlace(r.p, r.layer)), removedIds: [] };
  }

  private async changes(cityId: string, timeZone: string, since: Date): Promise<PlacesSync> {
    const cursor = new Date().toISOString();
    const [layers, rows] = await Promise.all([
      this.layers(),
      this.db
        .select({ p: places, layer: mapLayers.slug })
        .from(places)
        .innerJoin(mapLayers, eq(mapLayers.id, places.layerId))
        .where(and(eq(places.cityId, cityId), gte(places.updatedAt, new Date(since.getTime() - OVERLAP_MS)))),
    ]);
    const visible = (p: PlaceRow) => p.status === 'published' && !p.deletedAt;
    return {
      full: false,
      cursor,
      timeZone,
      layers,
      places: rows.filter((r) => visible(r.p)).map((r) => toPlace(r.p, r.layer)),
      // Drafts never published are listed too: only their random id, which no device holds.
      removedIds: rows.filter((r) => !visible(r.p)).map((r) => r.p.id),
    };
  }

  private async layers(): Promise<MapLayerInfo[]> {
    const rows = await this.db.select().from(mapLayers).where(eq(mapLayers.isActive, true)).orderBy(asc(mapLayers.sortOrder), asc(mapLayers.slug));
    return rows.map((l) => ({ slug: l.slug, nameAr: l.nameAr, icon: l.icon, color: l.color, sortOrder: l.sortOrder, businessCategorySlug: l.businessCategorySlug }));
  }
}

function toPlace(p: PlaceRow, layer: string): CityPlace {
  return {
    id: p.id,
    slug: p.slug,
    layer,
    name: p.name,
    addressHint: p.addressHint,
    lat: p.lat,
    lng: p.lng,
    phone: p.phone,
    whatsapp: p.whatsapp,
    openingHours: p.openingHours?.length ? p.openingHours : null,
    lastVerifiedAt: p.lastVerifiedAt?.toISOString() ?? null,
    isSample: p.isSample,
    businessId: p.businessId,
  };
}

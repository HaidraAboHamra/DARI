import { Inject, Injectable } from '@nestjs/common';
import type { CityPlace, DutyShift, MapLayerInfo, PlacesSync } from '@dari/contracts';
import { and, asc, eq, gte, isNull, or, type SQL, sql } from 'drizzle-orm';
import { DB_READ, type Database } from '../../infrastructure/database/database.module';
import { guideArticles, mapLayers, pharmacyDuty, places } from '../../infrastructure/database/schema';
import { CacheService } from '../../infrastructure/redis/cache.service';
import { CitiesService } from '../cities/cities.service';

const TTL_SECONDS = 30;
/** Rows committed around the previous sync are sent again rather than risk missing one. */
const OVERLAP_MS = 60_000;

type PlaceRow = typeof places.$inferSelect;
/** The place's published guide page, if any. */
const guideSlug = sql<string | null>`(select g.slug from ${guideArticles} g where g.place_id = ${places.id} and g.status = 'published' order by g.sort_order, g.slug limit 1)`;
/** Duty days from yesterday on: a night duty runs past midnight. */
const dutyOf = (timeZone: string) =>
  sql<DutyShift[]>`(select coalesce(json_agg(json_build_object('date', d.date, 'from', d.starts_at, 'to', d.ends_at) order by d.date), '[]'::json) from ${pharmacyDuty} d where d.place_id = ${places.id} and d.date >= (now() at time zone ${timeZone})::date - 1)`;
/** Publishing or hiding a guide page changes the place's card, so devices must hear about it. */
const guideChangedSince = (t: Date): SQL => sql`exists (select 1 from ${guideArticles} g where g.place_id = ${places.id} and g.updated_at >= ${t.toISOString()})`;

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
        .select({ p: places, layer: mapLayers.slug, guide: guideSlug, duty: dutyOf(timeZone) })
        .from(places)
        .innerJoin(mapLayers, eq(mapLayers.id, places.layerId))
        .where(and(eq(places.cityId, cityId), eq(places.status, 'published'), isNull(places.deletedAt), eq(mapLayers.isActive, true)))
        .orderBy(asc(places.name)),
    ]);
    return { full: true, cursor, timeZone, layers, places: rows.map((r) => toPlace(r.p, r.layer, r.guide, r.duty)), removedIds: [] };
  }

  private async changes(cityId: string, timeZone: string, since: Date): Promise<PlacesSync> {
    const cursor = new Date().toISOString();
    const from = new Date(since.getTime() - OVERLAP_MS);
    const [layers, rows] = await Promise.all([
      this.layers(),
      this.db
        .select({ p: places, layer: mapLayers.slug, guide: guideSlug, duty: dutyOf(timeZone) })
        .from(places)
        .innerJoin(mapLayers, eq(mapLayers.id, places.layerId))
        .where(and(eq(places.cityId, cityId), or(gte(places.updatedAt, from), guideChangedSince(from)))),
    ]);
    const visible = (p: PlaceRow) => p.status === 'published' && !p.deletedAt;
    return {
      full: false,
      cursor,
      timeZone,
      layers,
      places: rows.filter((r) => visible(r.p)).map((r) => toPlace(r.p, r.layer, r.guide, r.duty)),
      // Drafts never published are listed too: only their random id, which no device holds.
      removedIds: rows.filter((r) => !visible(r.p)).map((r) => r.p.id),
    };
  }

  private async layers(): Promise<MapLayerInfo[]> {
    const rows = await this.db.select().from(mapLayers).where(eq(mapLayers.isActive, true)).orderBy(asc(mapLayers.sortOrder), asc(mapLayers.slug));
    return rows.map((l) => ({ slug: l.slug, nameAr: l.nameAr, icon: l.icon, color: l.color, sortOrder: l.sortOrder, businessCategorySlug: l.businessCategorySlug }));
  }
}

function toPlace(p: PlaceRow, layer: string, guide: string | null, duty: DutyShift[]): CityPlace {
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
    guideSlug: guide,
    ...(duty.length > 0 && { duty }),
  };
}

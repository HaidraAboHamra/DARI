import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  type AdminPlace,
  type AdminPlacesPage,
  type AdminPlacesQuery,
  type DutyQuery,
  type DutyTable,
  localDate,
  matchesArabic,
  MAX_DUTY_DAYS_AHEAD,
  type SaveDutyInput,
  type SavePlaceInput,
} from '@dari/contracts';
import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { mapLayers, pharmacyDuty, places } from '../../infrastructure/database/schema';
import { CacheService } from '../../infrastructure/redis/cache.service';
import { CitiesService } from '../cities/cities.service';
import { AuditService } from '../platform/audit.service';

const PAGE_SIZE = 30;
/** Only this layer has a duty table. */
const DUTY_LAYER = 'pharmacies';

type PlaceRow = typeof places.$inferSelect;
type Shift = { placeId: string; date: string; startsAt: string | null; endsAt: string | null };

/** Write side of the city map. Every change goes through Drizzle, which moves `updated_at`: that is how phones hear of it. */
@Injectable()
export class PlacesAdminService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly cities: CitiesService,
    private readonly cache: CacheService,
    private readonly audit: AuditService,
  ) {}

  async list(q: AdminPlacesQuery): Promise<AdminPlacesPage> {
    const city = await this.cities.getBySlug(q.city);
    const rows = await this.db
      .select({ p: places, layer: mapLayers.slug, layerName: mapLayers.nameAr })
      .from(places)
      .innerJoin(mapLayers, eq(mapLayers.id, places.layerId))
      .where(and(eq(places.cityId, city.id), isNull(places.deletedAt), q.layer ? eq(mapLayers.slug, q.layer) : undefined))
      .orderBy(asc(places.name), asc(places.id));
    // A city holds hundreds of places, and the Arabic matching lives in shared code, not in SQL.
    const found = q.q ? rows.filter((r) => matchesArabic(q.q!, r.p.name, r.p.addressHint, r.layerName)) : rows;
    return { items: found.slice((q.page - 1) * PAGE_SIZE, q.page * PAGE_SIZE).map((r) => toAdminPlace(r.p, r.layer)), total: found.length, page: q.page, pageSize: PAGE_SIZE };
  }

  async one(id: string): Promise<AdminPlace> {
    const [row] = await this.db
      .select({ p: places, layer: mapLayers.slug })
      .from(places)
      .innerJoin(mapLayers, eq(mapLayers.id, places.layerId))
      .where(and(eq(places.id, id), isNull(places.deletedAt)));
    if (!row) throw new NotFoundError('المكان');
    return toAdminPlace(row.p, row.layer);
  }

  async create(actor: AuthUser, citySlug: string, input: SavePlaceInput): Promise<AdminPlace> {
    const city = await this.cities.getBySlug(citySlug);
    const id = await this.db.transaction((tx) => this.createIn(tx, actor, city.id, input));
    await this.changed(city.id);
    return this.one(id);
  }

  async update(actor: AuthUser, id: string, input: SavePlaceInput): Promise<AdminPlace> {
    const cityId = await this.db.transaction((tx) => this.updateIn(tx, actor, id, input));
    await this.changed(cityId);
    return this.one(id);
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const cityId = await this.db.transaction((tx) => this.removeIn(tx, actor, id));
    await this.changed(cityId);
  }

  // ── Inside a caller's transaction (approving a suggestion) ──

  async createIn(tx: DbExecutor, actor: AuthUser, cityId: string, input: SavePlaceInput): Promise<string> {
    const [row] = await tx
      .insert(places)
      .values({ ...(await this.columns(input)), cityId, slug: `p-${randomUUID().replaceAll('-', '').slice(0, 12)}` })
      .returning();
    await this.audit.record(tx, { actorId: actor.id, action: 'place.created', entityType: 'place', entityId: row!.id, changes: { name: input.name, published: input.published } });
    return row!.id;
  }

  async updateIn(tx: DbExecutor, actor: AuthUser, id: string, input: SavePlaceInput): Promise<string> {
    const before = await this.locked(tx, id);
    const next = await this.columns(input);
    await tx.update(places).set(next).where(eq(places.id, id));
    const changes = Object.fromEntries(
      (Object.keys(next) as (keyof typeof next)[])
        .filter((k) => k !== 'lastVerifiedAt' && JSON.stringify(before[k] ?? null) !== JSON.stringify(next[k] ?? null))
        .map((k) => [k, { from: before[k] ?? null, to: next[k] ?? null }]),
    );
    await this.audit.record(tx, { actorId: actor.id, action: 'place.updated', entityType: 'place', entityId: id, changes });
    return before.cityId;
  }

  async removeIn(tx: DbExecutor, actor: AuthUser, id: string): Promise<string> {
    const before = await this.locked(tx, id);
    await tx.update(places).set({ deletedAt: new Date() }).where(eq(places.id, id));
    await this.audit.record(tx, { actorId: actor.id, action: 'place.removed', entityType: 'place', entityId: id, changes: { name: before.name } });
    return before.cityId;
  }

  /** The next full copy of the map must already hold the change. */
  changed(cityId: string): Promise<void> {
    return this.cache.invalidate(`map:places:${cityId}`);
  }

  async layerId(slug: string): Promise<string> {
    const [layer] = await this.db.select({ id: mapLayers.id }).from(mapLayers).where(and(eq(mapLayers.slug, slug), eq(mapLayers.isActive, true)));
    if (!layer) throw new ValidationError('نوع المكان غير معروف', [{ path: 'layer', message: 'اختر نوع المكان' }]);
    return layer.id;
  }

  // ── Duty table ──

  async duty(q: DutyQuery): Promise<DutyTable> {
    if (q.to < q.from || addDays(q.from, MAX_DUTY_DAYS_AHEAD) < q.to) throw new ValidationError('المدة غير صالحة');
    const city = await this.cities.getBySlug(q.city);
    const pharmacies = await this.pharmacies(city.id);
    const shifts = pharmacies.length
      ? await this.db
          .select()
          .from(pharmacyDuty)
          .where(and(inArray(pharmacyDuty.placeId, pharmacies.map((p) => p.id)), gte(pharmacyDuty.date, q.from), lte(pharmacyDuty.date, q.to)))
      : [];
    const nameOf = new Map(pharmacies.map((p) => [p.id, p.name]));
    const days: DutyTable['days'] = [];
    for (let date = q.from; date <= q.to; date = addDays(date, 1)) {
      const list = shifts.filter((s) => s.date === date).map((s) => ({ placeId: s.placeId, name: nameOf.get(s.placeId)!, from: s.startsAt, to: s.endsAt }));
      days.push({ date, shifts: list.sort((a, b) => a.name.localeCompare(b.name, 'ar')) });
    }
    return { days, pharmacies };
  }

  async saveDuty(actor: AuthUser, input: SaveDutyInput): Promise<DutyTable> {
    const city = await this.cities.getBySlug(input.city);
    const today = localDate(new Date(), city.timezone);
    // Yesterday stays open: a night duty runs past midnight.
    if (input.date < addDays(today, -1)) throw new ValidationError('لا يمكن تعديل مناوبة يوم مضى');
    if (input.date > addDays(today, MAX_DUTY_DAYS_AHEAD)) throw new ValidationError('التاريخ بعيد جداً');
    const allowed = (await this.pharmacies(city.id)).map((p) => p.id);
    if (input.shifts.some((s) => !allowed.includes(s.placeId))) throw new ValidationError('اختر صيدلية منشورة على الخريطة');

    await this.db.transaction(async (tx) => {
      // One writer per city at a time, so two managers saving the same day cannot mix their lists.
      if (allowed.length) await tx.select({ id: places.id }).from(places).where(inArray(places.id, allowed)).orderBy(asc(places.id)).for('update');
      const before = allowed.length ? await tx.delete(pharmacyDuty).where(and(eq(pharmacyDuty.date, input.date), inArray(pharmacyDuty.placeId, allowed))).returning() : [];
      const rows: Shift[] = input.shifts.map((s) => ({ placeId: s.placeId, date: input.date, startsAt: s.from, endsAt: s.to }));
      if (rows.length) await tx.insert(pharmacyDuty).values(rows);
      const touched = [...new Set([...before, ...rows].map((s) => s.placeId))];
      if (touched.length) await tx.update(places).set({ updatedAt: new Date() }).where(inArray(places.id, touched));
      await this.audit.record(tx, { actorId: actor.id, action: 'duty.saved', entityType: 'city', entityId: city.id, changes: { date: input.date, shifts: input.shifts } });
    });
    await this.changed(city.id);
    return this.duty({ city: input.city, from: input.date, to: input.date });
  }

  private async pharmacies(cityId: string): Promise<DutyTable['pharmacies']> {
    return this.db
      .select({ id: places.id, name: places.name, addressHint: places.addressHint })
      .from(places)
      .innerJoin(mapLayers, eq(mapLayers.id, places.layerId))
      .where(and(eq(places.cityId, cityId), eq(mapLayers.slug, DUTY_LAYER), eq(places.status, 'published'), isNull(places.deletedAt)))
      .orderBy(asc(places.name));
  }

  private async locked(tx: DbExecutor, id: string): Promise<PlaceRow> {
    const [row] = await tx.select().from(places).where(and(eq(places.id, id), isNull(places.deletedAt))).for('update');
    if (!row) throw new NotFoundError('المكان');
    return row;
  }

  private async columns(input: SavePlaceInput) {
    return {
      name: input.name,
      layerId: await this.layerId(input.layer),
      addressHint: input.addressHint,
      lat: input.lat,
      lng: input.lng,
      phone: input.phone,
      whatsapp: input.whatsapp,
      openingHours: input.openingHours,
      status: input.published ? ('published' as const) : ('draft' as const),
      ...(input.verified && { lastVerifiedAt: new Date() }),
    };
  }
}

export function toAdminPlace(p: PlaceRow, layer: string): AdminPlace {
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
    status: p.status,
    updatedAt: p.updatedAt.toISOString(),
  };
}

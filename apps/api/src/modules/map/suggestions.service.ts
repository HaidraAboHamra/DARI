import { Inject, Injectable } from '@nestjs/common';
import {
  type AdminSuggestion,
  type ApproveSuggestionInput,
  type CreateSuggestionInput,
  distanceKm,
  matchesArabic,
  type MySuggestion,
  type Page,
  type SuggestionsQuery,
} from '@dari/contracts';
import { and, asc, count, desc, eq, gt, isNull, lt } from 'drizzle-orm';
import type Redis from 'ioredis';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError, RateLimitedError, ValidationError } from '../../common/errors/app-error';
import { decodeCursor, toPage } from '../../common/pagination/cursor';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { mapLayers, places, placeSuggestions, users } from '../../infrastructure/database/schema';
import { REDIS } from '../../infrastructure/redis/redis.module';
import { CitiesService } from '../cities/cities.service';
import { MediaService } from '../media/media.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../platform/audit.service';
import { PlacesAdminService, toAdminPlace } from './places-admin.service';

export const SUGGESTIONS_PER_DAY = 10;
const DAY_SECONDS = 86_400;
/** Same spot, or the same name within a few streets: probably already on the map. */
const NEAR_KM = 0.04;
const SAME_NAME_KM = 0.6;

type Row = typeof placeSuggestions.$inferSelect;

/** Visitors propose, a manager decides. Nothing sent here is public before it is approved. */
@Injectable()
export class SuggestionsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly cities: CitiesService,
    private readonly media: MediaService,
    private readonly admin: PlacesAdminService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(user: AuthUser, input: CreateSuggestionInput): Promise<MySuggestion> {
    // A phone that lost the answer sends again: same key, same suggestion, no new quota.
    const known = await this.byClientKey(user.id, input.clientKey);
    if (known) return known;

    let cityId: string;
    if (input.kind === 'new') cityId = (await this.cities.getBySlug(input.city)).id;
    else {
      const [place] = await this.db.select().from(places).where(and(eq(places.id, input.placeId), eq(places.status, 'published'), isNull(places.deletedAt)));
      if (!place) throw new NotFoundError('المكان');
      cityId = place.cityId;
    }
    if (input.proposal.layer) await this.admin.layerId(input.proposal.layer);
    const photos = await this.media.ownUrls(input.photos, user.id);

    const quota = `map:suggest:${user.id}`;
    const used = await this.redis.incr(quota);
    if (used === 1) await this.redis.expire(quota, DAY_SECONDS);
    if (used > SUGGESTIONS_PER_DAY) throw new RateLimitedError(Math.max(await this.redis.ttl(quota), 1));

    await this.db
      .insert(placeSuggestions)
      .values({
        cityId,
        userId: user.id,
        clientKey: input.clientKey,
        kind: input.kind,
        placeId: input.kind === 'correction' ? input.placeId : null,
        proposal: input.proposal,
        gone: input.kind === 'correction' && input.gone,
        note: input.note ?? null,
        photos,
      })
      .onConflictDoNothing({ target: [placeSuggestions.userId, placeSuggestions.clientKey] });
    return (await this.byClientKey(user.id, input.clientKey))!;
  }

  async mine(userId: string): Promise<MySuggestion[]> {
    const rows = await this.db
      .select({ s: placeSuggestions, placeName: places.name })
      .from(placeSuggestions)
      .leftJoin(places, eq(places.id, placeSuggestions.placeId))
      .where(eq(placeSuggestions.userId, userId))
      .orderBy(desc(placeSuggestions.id))
      .limit(20);
    return rows.map((r) => toMine(r.s, r.placeName));
  }

  async pendingCount(citySlug: string): Promise<{ pending: number }> {
    const city = await this.cities.getBySlug(citySlug);
    const [row] = await this.db.select({ n: count() }).from(placeSuggestions).where(and(eq(placeSuggestions.cityId, city.id), eq(placeSuggestions.status, 'pending')));
    return { pending: row!.n };
  }

  async list(q: SuggestionsQuery): Promise<Page<AdminSuggestion>> {
    const city = await this.cities.getBySlug(q.city);
    const after = decodeCursor<[string]>(q.cursor, 1);
    // Waiting ones oldest first (first come, first served); decided ones newest first.
    const waiting = q.status === 'pending';
    const rows = await this.rows()
      .where(
        and(
          eq(placeSuggestions.cityId, city.id),
          eq(placeSuggestions.status, q.status),
          after ? (waiting ? gt(placeSuggestions.id, after[0]) : lt(placeSuggestions.id, after[0])) : undefined,
        ),
      )
      .orderBy(waiting ? asc(placeSuggestions.id) : desc(placeSuggestions.id))
      .limit(q.limit + 1);
    return toPage(rows, q.limit, (r) => toAdmin(r, []), (r) => [r.s.id]);
  }

  async one(id: string): Promise<AdminSuggestion> {
    const [row] = await this.rows().where(eq(placeSuggestions.id, id));
    if (!row) throw new NotFoundError('الاقتراح');
    return toAdmin(row, row.s.kind === 'new' && row.s.status === 'pending' ? await this.similar(row.s) : []);
  }

  async approve(actor: AuthUser, id: string, input: ApproveSuggestionInput): Promise<AdminSuggestion> {
    const done = await this.db.transaction(async (tx) => {
      const s = await this.lockPending(tx, id);
      let placeId = s.placeId;
      if (input.action === 'remove') {
        if (s.kind !== 'correction' || !placeId) throw new ValidationError('لا يوجد مكان على الخريطة لحذفه');
        await this.admin.removeIn(tx, actor, placeId);
      } else if (s.kind === 'new') placeId = await this.admin.createIn(tx, actor, s.cityId, input.place);
      else {
        if (!placeId) throw new ConflictError('المكان لم يعد على الخريطة. ارفض الاقتراح أو أضف المكان من جديد');
        await this.admin.updateIn(tx, actor, placeId, input.place);
      }
      const [row] = await tx.update(placeSuggestions).set({ status: 'approved', placeId, reviewedBy: actor.id, reviewedAt: new Date() }).where(eq(placeSuggestions.id, id)).returning();
      await this.audit.record(tx, { actorId: actor.id, action: 'suggestion.approved', entityType: 'place_suggestion', entityId: id, changes: { kind: s.kind, action: input.action, placeId } });
      return row!;
    });
    await this.admin.changed(done.cityId);
    const result = await this.one(id);
    await this.notifications.notify([
      {
        userId: done.userId,
        type: 'map.suggestion',
        title: 'قُبل اقتراحك على الخريطة',
        body: input.action === 'remove' ? `شكراً لك، حذفنا «${result.title}» من الخريطة.` : `شكراً لك، «${result.title}» ${input.place.published ? 'صار ظاهراً على الخريطة' : 'قيد التجهيز للنشر'}.`,
        data: { suggestionId: id },
      },
    ]);
    return result;
  }

  async reject(actor: AuthUser, id: string, reason: string): Promise<AdminSuggestion> {
    const done = await this.db.transaction(async (tx) => {
      await this.lockPending(tx, id);
      const [row] = await tx.update(placeSuggestions).set({ status: 'rejected', reviewNote: reason, reviewedBy: actor.id, reviewedAt: new Date() }).where(eq(placeSuggestions.id, id)).returning();
      await this.audit.record(tx, { actorId: actor.id, action: 'suggestion.rejected', entityType: 'place_suggestion', entityId: id, changes: { reason } });
      return row!;
    });
    const result = await this.one(id);
    await this.notifications.notify([{ userId: done.userId, type: 'map.suggestion', title: 'لم يُقبل اقتراحك على الخريطة', body: `«${result.title}»: ${reason}`, data: { suggestionId: id } }]);
    return result;
  }

  /** Two managers deciding at once: the second waits, then learns it was already decided. */
  private async lockPending(tx: Parameters<Parameters<Database['transaction']>[0]>[0], id: string): Promise<Row> {
    const [s] = await tx.select().from(placeSuggestions).where(eq(placeSuggestions.id, id)).for('update');
    if (!s) throw new NotFoundError('الاقتراح');
    if (s.status !== 'pending') throw new ConflictError('راجع مدير آخر هذا الاقتراح قبلك', 'ALREADY_REVIEWED');
    return s;
  }

  private rows() {
    return this.db
      .select({ s: placeSuggestions, name: users.name, phone: users.phone, place: places, layer: mapLayers.slug })
      .from(placeSuggestions)
      .innerJoin(users, eq(users.id, placeSuggestions.userId))
      .leftJoin(places, eq(places.id, placeSuggestions.placeId))
      .leftJoin(mapLayers, eq(mapLayers.id, places.layerId))
      .$dynamic();
  }

  private async byClientKey(userId: string, clientKey: string): Promise<MySuggestion | null> {
    const [row] = await this.db
      .select({ s: placeSuggestions, placeName: places.name })
      .from(placeSuggestions)
      .leftJoin(places, eq(places.id, placeSuggestions.placeId))
      .where(and(eq(placeSuggestions.userId, userId), eq(placeSuggestions.clientKey, clientKey)));
    return row ? toMine(row.s, row.placeName) : null;
  }

  private async similar(s: Row): Promise<AdminSuggestion['similar']> {
    const { lat, lng, name } = s.proposal;
    if (lat === undefined || lng === undefined) return [];
    const rows = await this.db.select().from(places).where(and(eq(places.cityId, s.cityId), isNull(places.deletedAt)));
    return rows
      .map((p) => ({ slug: p.slug, name: p.name, km: distanceKm({ lat, lng }, p) }))
      .filter((p) => p.km <= NEAR_KM || (p.km <= SAME_NAME_KM && !!name && (matchesArabic(name, p.name) || matchesArabic(p.name, name))))
      .sort((a, b) => a.km - b.km)
      .slice(0, 5)
      .map((p) => ({ slug: p.slug, name: p.name, meters: Math.round(p.km * 1000) }));
  }
}

function toMine(s: Row, placeName: string | null): MySuggestion {
  return {
    id: s.id,
    kind: s.kind,
    status: s.status,
    title: (s.kind === 'new' ? s.proposal.name : placeName) ?? placeName ?? 'مكان لم يعد على الخريطة',
    reviewNote: s.reviewNote,
    createdAt: s.createdAt.toISOString(),
  };
}

function toAdmin(r: { s: Row; name: string | null; phone: string; place: typeof places.$inferSelect | null; layer: string | null }, similar: AdminSuggestion['similar']): AdminSuggestion {
  return {
    ...toMine(r.s, r.place?.name ?? null),
    proposal: r.s.proposal,
    gone: r.s.gone,
    note: r.s.note,
    photos: r.s.photos,
    sender: { name: r.name, phone: r.phone },
    place: r.place && r.layer && !r.place.deletedAt ? toAdminPlace(r.place, r.layer) : null,
    similar,
    reviewedAt: r.s.reviewedAt?.toISOString() ?? null,
  };
}

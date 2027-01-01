import { money } from '@dari/contracts/i18n';
import { Inject, Injectable } from '@nestjs/common';
import {
  type CityOffer,
  type Connection,
  type Coupon,
  couponDiscount,
  type CreateBroadcastInput,
  type CouponKind,
  type CreateCouponInput,
  createCouponSchema,
  type Deal,
  type Favorite,
  type FavoriteInput,
  type Vertical,
} from '@dari/contracts';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, notInArray, or, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import {
  broadcasts,
  businesses,
  cityEvents,
  coupons,
  customerRelationships,
  favorites,
  orders,
  products,
  propertyListings,
} from '../../infrastructure/database/schema';
import { toProduct } from '../catalog/catalog.service';
import { CitiesService } from '../cities/cities.service';
import { BusinessAccessService } from '../directory/business-access.service';
import { BusinessesRepository } from '../directory/businesses.repository';
import { BusinessesService } from '../directory/businesses.service';
import { PlansService } from '../directory/plans.service';
import { AuditService } from '../platform/audit.service';
import { OutboxService } from '../platform/outbox.service';

type CouponRow = typeof coupons.$inferSelect;
const BROADCAST_COOLDOWN_HOURS = 24;

/** A code that works for one order, and what it takes off the goods. */
export interface UsableCoupon {
  id: string;
  code: string;
  title: string;
  kind: CouponKind;
  discount: number;
  maxDiscount: number | null;
  byDari: boolean;
}

/**
 * Merchant marketing & citizen loyalty (blueprint §7.1 Marketing, §8 Customer Connect):
 * consented relationships, broadcasts without exposing contacts, coupons, favorites.
 */
@Injectable()
export class MarketingService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly businesses: BusinessesService,
    private readonly repo: BusinessesRepository,
    private readonly access: BusinessAccessService,
    private readonly plans: PlansService,
    private readonly outbox: OutboxService,
    private readonly cities: CitiesService,
    private readonly audit: AuditService,
  ) {}

  // ── Customer Connect ─────────────────────────────────────────────────────
  /** Explicit opt-in (QR / link). Re-consent after a revoke is allowed. */
  async connect(user: AuthUser, businessId: string): Promise<void> {
    await this.businesses.getActiveById(businessId);
    await this.db
      .insert(customerRelationships)
      .values({ businessId, userId: user.id, source: 'connect', consentedAt: new Date() })
      .onConflictDoUpdate({
        target: [customerRelationships.businessId, customerRelationships.userId],
        set: { consentedAt: sql`now()`, revokedAt: null },
      });
  }

  async disconnect(user: AuthUser, businessId: string): Promise<void> {
    await this.db
      .update(customerRelationships)
      .set({ revokedAt: new Date() })
      .where(and(eq(customerRelationships.businessId, businessId), eq(customerRelationships.userId, user.id)));
  }

  async connections(user: AuthUser): Promise<Connection[]> {
    const rows = await this.db
      .select({ businessId: customerRelationships.businessId, consentedAt: customerRelationships.consentedAt })
      .from(customerRelationships)
      .where(and(eq(customerRelationships.userId, user.id), isNotNull(customerRelationships.consentedAt), isNull(customerRelationships.revokedAt)));
    const summaries = await this.repo.findSummariesByIds(rows.map((r) => r.businessId));
    return rows
      .filter((r) => summaries.has(r.businessId))
      .map((r) => ({ business: summaries.get(r.businessId)!, consentedAt: r.consentedAt!.toISOString() }));
  }

  async audienceSize(user: AuthUser, businessId: string): Promise<{ consented: number }> {
    await this.access.require(user, businessId, 'customers.view');
    return { consented: await this.consentedCount(this.db, businessId) };
  }

  // ── Broadcasts ───────────────────────────────────────────────────────────
  async broadcast(user: AuthUser, businessId: string, input: CreateBroadcastInput): Promise<{ audience: number }> {
    await this.access.require(user, businessId, 'marketing.write');
    await this.plans.assertService(businessId, 'broadcasts');
    const business = await this.businesses.getActiveById(businessId);
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`broadcast:${businessId}`}, 0))`);
      const [recent] = await tx
        .select({ id: broadcasts.id })
        .from(broadcasts)
        .where(and(eq(broadcasts.businessId, businessId), gt(broadcasts.createdAt, sql`now() - make_interval(hours => ${BROADCAST_COOLDOWN_HOURS})`)))
        .limit(1);
      if (recent) throw new ConflictError('يمكن إرسال رسالة واحدة يومياً لحماية الزبائن من الإزعاج', 'BROADCAST_COOLDOWN');
      const audience = await this.consentedCount(tx, businessId);
      const [row] = await tx.insert(broadcasts).values({ businessId, createdById: user.id, title: input.title, body: input.body, audienceCount: audience }).returning({ id: broadcasts.id });
      await this.outbox.record(tx, { type: 'broadcast.created', aggregateId: row!.id, payload: { businessId, businessName: business.name, title: input.title, body: input.body } });
      return { audience };
    });
  }

  async listBroadcasts(user: AuthUser, businessId: string) {
    await this.access.require(user, businessId, 'marketing.write');
    const rows = await this.db.select().from(broadcasts).where(eq(broadcasts.businessId, businessId)).orderBy(desc(broadcasts.id)).limit(30);
    return rows.map((b) => ({ id: b.id, title: b.title, body: b.body, audienceCount: b.audienceCount, createdAt: b.createdAt.toISOString() }));
  }

  // ── Coupons ──────────────────────────────────────────────────────────────
  async createCoupon(user: AuthUser, businessId: string, input: CreateCouponInput): Promise<Coupon> {
    await this.access.require(user, businessId, 'marketing.write');
    await this.plans.assertService(businessId, 'coupons');
    const data = createCouponSchema.parse(input);
    const [row] = await this.db
      .insert(coupons)
      .values({ ...data, businessId, startsAt: data.startsAt ?? null, endsAt: data.endsAt ?? null })
      .onConflictDoNothing({ target: [coupons.businessId, coupons.code] })
      .returning();
    if (!row) throw new ConflictError('الكود مستخدم مسبقاً', 'DUPLICATE_CODE');
    return toCoupon(row);
  }

  async listCoupons(user: AuthUser, businessId: string): Promise<Coupon[]> {
    await this.access.require(user, businessId, 'marketing.write');
    const rows = await this.db.select().from(coupons).where(eq(coupons.businessId, businessId)).orderBy(desc(coupons.createdAt));
    return rows.map(toCoupon);
  }

  async setCouponActive(user: AuthUser, businessId: string, couponId: string, isActive: boolean): Promise<void> {
    await this.access.require(user, businessId, 'marketing.write');
    await this.db.update(coupons).set({ isActive }).where(and(eq(coupons.id, couponId), eq(coupons.businessId, businessId)));
  }

  /** Public offers across a city's active businesses (offer banners), newest first. */
  async cityOffers(citySlug: string, vertical: Vertical | undefined, limit: number): Promise<CityOffer[]> {
    const city = await this.cities.getBySlug(citySlug);
    const conditions = [eq(businesses.cityId, city.id), eq(businesses.status, 'active'), eq(coupons.isPublic, true), ...activeCouponConditions()];
    if (vertical) conditions.push(eq(businesses.vertical, vertical));
    const rows = await this.db
      .select({ coupon: coupons })
      .from(coupons)
      .innerJoin(businesses, eq(businesses.id, coupons.businessId))
      .where(and(...conditions))
      .orderBy(desc(coupons.id))
      .limit(limit * 2);
    const usable = rows.map((r) => r.coupon).filter((c) => c.maxUses === null || c.usedCount < c.maxUses);
    const summaries = await this.repo.findSummariesByIds([...new Set(usable.map((c) => c.businessId!))]);
    return usable.slice(0, limit).flatMap((c) => {
      const business = summaries.get(c.businessId!);
      return business ? [{ coupon: toCoupon(c), business }] : [];
    });
  }

  /** Public offers shown on the business page. */
  async publicOffers(businessId: string): Promise<Coupon[]> {
    const rows = await this.db.select().from(coupons).where(and(eq(coupons.businessId, businessId), eq(coupons.isPublic, true), ...activeCouponConditions()));
    return rows.filter((c) => c.maxUses === null || c.usedCount < c.maxUses).map(toCoupon);
  }

  async previewCoupon(user: AuthUser, businessId: string, code: string, subtotal: number): Promise<{ code: string; title: string; discount: number }> {
    const { code: known, title, discount } = await this.couponFor(this.db, user.id, businessId, code, subtotal);
    return { code: known, title, discount };
  }

  /** The code as this customer may use it now on goods worth `subtotal`; throws the reason when they may not. */
  async couponFor(db: DbExecutor, userId: string | null, businessId: string, code: string, subtotal: number): Promise<UsableCoupon> {
    const c = await this.findUsable(db, businessId, code);
    if (subtotal < c.minOrder) throw new ConflictError(`هذا الكود للطلبات من ${money(c.minOrder)} وما فوق`, 'COUPON_MIN_ORDER', { minOrder: c.minOrder });
    if (c.maxUses !== null && c.usedCount >= c.maxUses) throw new ConflictError('انتهت استخدامات هذا الكود', 'COUPON_EXHAUSTED');
    if (userId) await this.assertAllowed(db, c, userId);
    return { id: c.id, code: c.code, title: c.title, kind: c.kind, discount: couponDiscount(c, subtotal), maxDiscount: c.maxDiscount, byDari: c.businessId === null };
  }

  /** Codes anyone may see that this customer can use on a cart worth `subtotal`: the shop's and Dari's. */
  async codesFor(userId: string | null, businessId: string, subtotal: number): Promise<Coupon[]> {
    const rows = await this.db
      .select()
      .from(coupons)
      .where(and(or(eq(coupons.businessId, businessId), isNull(coupons.businessId)), eq(coupons.isPublic, true), lte(coupons.minOrder, subtotal), or(isNull(coupons.maxUses), gt(coupons.maxUses, coupons.usedCount)), ...activeCouponConditions()))
      .orderBy(desc(coupons.id))
      .limit(6);
    const open = await Promise.all(rows.map((c) => (userId ? this.assertAllowed(this.db, c, userId).then(() => true, () => false) : true)));
    return rows.filter((_, i) => open[i]).map(toCoupon);
  }

  /** Takes one use inside the order's transaction. The row stays locked until it commits, so no limit can be passed by two orders at once. */
  async consume(tx: DbExecutor, couponId: string, userId: string): Promise<void> {
    const [used] = await tx
      .update(coupons)
      .set({ usedCount: sql`${coupons.usedCount} + 1` })
      .where(and(eq(coupons.id, couponId), or(isNull(coupons.maxUses), sql`${coupons.usedCount} < ${coupons.maxUses}`)))
      .returning();
    if (!used) throw new ConflictError('انتهت استخدامات هذا الكود', 'COUPON_EXHAUSTED');
    await this.assertAllowed(tx, used, userId);
  }

  private async assertAllowed(db: DbExecutor, c: CouponRow, userId: string): Promise<void> {
    if (c.perUser === null && !c.firstOrder) return;
    const [mine] = await db
      .select({ orders: sql<number>`count(*)::int`, uses: sql<number>`count(*) filter (where ${eq(orders.couponId, c.id)})::int` })
      .from(orders)
      .where(and(eq(orders.customerId, userId), notInArray(orders.status, ['cancelled', 'rejected'])));
    if (c.firstOrder && mine!.orders > 0) throw new ConflictError('هذا الكود للطلب الأول فقط', 'COUPON_FIRST_ORDER');
    if (c.perUser !== null && mine!.uses >= c.perUser) throw new ConflictError('استخدمت هذا الكود من قبل', 'COUPON_USED');
  }

  async release(tx: DbExecutor, couponId: string): Promise<void> {
    await tx.update(coupons).set({ usedCount: sql`greatest(${coupons.usedCount} - 1, 0)` }).where(eq(coupons.id, couponId));
  }

  /** The shop's own code first, then Dari's. */
  private async findUsable(db: DbExecutor, businessId: string, code: string): Promise<CouponRow> {
    const [coupon] = await db
      .select()
      .from(coupons)
      .where(and(or(eq(coupons.businessId, businessId), isNull(coupons.businessId)), eq(coupons.code, code.toUpperCase()), ...activeCouponConditions()))
      .orderBy(sql`${coupons.businessId} nulls last`)
      .limit(1);
    if (!coupon) throw new NotFoundError('الكود');
    return coupon;
  }

  // ── Dari's own codes and the day's deals ─────────────────────────────────
  async dariCodes(): Promise<Coupon[]> {
    const rows = await this.db.select().from(coupons).where(isNull(coupons.businessId)).orderBy(desc(coupons.id));
    return rows.map(toCoupon);
  }

  /** The ones anyone may be shown. */
  async publicCodes(): Promise<Coupon[]> {
    const rows = await this.db.select().from(coupons).where(and(isNull(coupons.businessId), eq(coupons.isPublic, true), ...activeCouponConditions())).orderBy(desc(coupons.id)).limit(10);
    return rows.filter((c) => c.maxUses === null || c.usedCount < c.maxUses).map(toCoupon);
  }

  async createDariCode(staff: AuthUser, input: CreateCouponInput): Promise<Coupon> {
    const data = createCouponSchema.parse(input);
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(coupons).values({ ...data, startsAt: data.startsAt ?? null, endsAt: data.endsAt ?? null }).onConflictDoNothing().returning();
      if (!row) throw new ConflictError('الكود مستخدم مسبقاً', 'DUPLICATE_CODE');
      await this.audit.record(tx, { actorId: staff.id, action: 'coupon.created', entityType: 'coupon', entityId: row.id, changes: { code: row.code, kind: row.kind, value: row.value } });
      return toCoupon(row);
    });
  }

  async setDariCodeActive(staff: AuthUser, id: string, isActive: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(coupons).set({ isActive }).where(and(eq(coupons.id, id), isNull(coupons.businessId))).returning({ code: coupons.code });
      if (!row) throw new NotFoundError('الكود');
      await this.audit.record(tx, { actorId: staff.id, action: 'coupon.switched', entityType: 'coupon', entityId: id, changes: { code: row.code, isActive } });
    });
  }

  /** What sells below its usual price now, the biggest cut first. */
  async deals(citySlug: string, limit: number): Promise<Deal[]> {
    const city = await this.cities.getBySlug(citySlug);
    const rows = await this.db
      .select({ product: products })
      .from(products)
      .innerJoin(businesses, eq(businesses.id, products.businessId))
      .where(
        and(
          eq(businesses.cityId, city.id),
          eq(businesses.status, 'active'),
          eq(businesses.acceptsOrders, true),
          inArray(businesses.vertical, city.config.orderingVerticals as Vertical[]),
          eq(products.isAvailable, true),
          isNull(products.deletedAt),
          isNull(products.parentId),
          or(isNull(products.stock), gt(products.stock, 0)),
          gt(products.compareAt, products.price),
        ),
      )
      .orderBy(sql`${products.price}::float8 / ${products.compareAt}`, desc(products.id))
      .limit(limit);
    const summaries = await this.repo.findSummariesByIds([...new Set(rows.map((r) => r.product.businessId))]);
    return rows.flatMap(({ product }) => {
      const business = summaries.get(product.businessId);
      return business ? [{ product: toProduct(product), business }] : [];
    });
  }

  // ── Favorites ────────────────────────────────────────────────────────────
  async addFavorite(user: AuthUser, input: FavoriteInput): Promise<void> {
    await this.db.insert(favorites).values({ userId: user.id, ...input }).onConflictDoNothing();
  }

  async removeFavorite(user: AuthUser, input: FavoriteInput): Promise<void> {
    await this.db
      .delete(favorites)
      .where(and(eq(favorites.userId, user.id), eq(favorites.entityType, input.entityType), eq(favorites.entityId, input.entityId)));
  }

  async listFavorites(user: AuthUser): Promise<Favorite[]> {
    const rows = await this.db.select().from(favorites).where(eq(favorites.userId, user.id)).orderBy(desc(favorites.createdAt)).limit(200);
    const ids = (type: string) => rows.filter((r) => r.entityType === type).map((r) => r.entityId);
    const [biz, listings, events] = await Promise.all([
      ids('business').length ? this.db.select({ id: businesses.id, title: businesses.name, slug: businesses.slug, vertical: businesses.vertical }).from(businesses).where(inArray(businesses.id, ids('business'))) : [],
      ids('listing').length ? this.db.select({ id: propertyListings.id, title: propertyListings.title }).from(propertyListings).where(inArray(propertyListings.id, ids('listing'))) : [],
      ids('event').length ? this.db.select({ id: cityEvents.id, title: cityEvents.title, kind: cityEvents.kind }).from(cityEvents).where(inArray(cityEvents.id, ids('event'))) : [],
    ]);
    const lookup = new Map<string, Omit<Favorite, 'createdAt' | 'entityType' | 'entityId'>>([
      ...biz.map((b) => [b.id, { title: b.title, href: `/b/${b.slug}`, vertical: b.vertical }] as const),
      ...listings.map((l) => [l.id, { title: l.title, href: `/property/${l.id}`, vertical: 'property' as const }] as const),
      ...events.map((e) => [e.id, { title: e.title, href: `/events/${e.id}`, vertical: e.kind === 'trip' ? ('trips' as const) : ('events' as const) }] as const),
    ]);
    return rows
      .filter((r) => lookup.has(r.entityId))
      .map((r) => ({ entityType: r.entityType, entityId: r.entityId, createdAt: r.createdAt.toISOString(), ...lookup.get(r.entityId)! }));
  }

  async isFavorite(user: AuthUser, input: FavoriteInput): Promise<boolean> {
    const [row] = await this.db
      .select({ id: favorites.entityId })
      .from(favorites)
      .where(and(eq(favorites.userId, user.id), eq(favorites.entityType, input.entityType), eq(favorites.entityId, input.entityId)));
    return Boolean(row);
  }

  private async consentedCount(db: DbExecutor, businessId: string): Promise<number> {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(customerRelationships)
      .where(and(eq(customerRelationships.businessId, businessId), isNotNull(customerRelationships.consentedAt), isNull(customerRelationships.revokedAt)));
    return row?.n ?? 0;
  }
}

function activeCouponConditions() {
  return [
    eq(coupons.isActive, true),
    or(isNull(coupons.startsAt), lte(coupons.startsAt, sql`now()`))!,
    or(isNull(coupons.endsAt), gt(coupons.endsAt, sql`now()`))!,
  ];
}

function toCoupon(c: CouponRow): Coupon {
  return {
    id: c.id,
    code: c.code,
    title: c.title,
    kind: c.kind,
    value: c.value,
    minOrder: c.minOrder,
    maxDiscount: c.maxDiscount,
    maxUses: c.maxUses,
    perUser: c.perUser,
    firstOrder: c.firstOrder,
    byDari: c.businessId === null,
    usedCount: c.usedCount,
    startsAt: c.startsAt?.toISOString() ?? null,
    endsAt: c.endsAt?.toISOString() ?? null,
    isPublic: c.isPublic,
    isActive: c.isActive,
  };
}

import { randomBytes, randomInt } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type AdminDriver,
  type AdminRide,
  type AdminRidesSummary,
  type ChatMessage,
  type ChatMessageInput,
  commissionOf,
  DEFAULT_RIDE_SETTINGS,
  type DriverApplyInput,
  type DriverHome,
  type DriverPingInput,
  type DriverProfile,
  type DriverReviewInput,
  type DriverStatus,
  type DriverSubscribeInput,
  estimateTrip,
  type GeoPoint,
  haversineKm,
  maskName,
  type Page,
  hasPlatformPermission,
  type Ride,
  RIDE_DRIVER_ACTIVE_STATUSES,
  RIDE_SCHEDULE,
  type RideAdvanceInput,
  type RideCanceller,
  type RideOffer,
  type RideQuote,
  type RideQuoteInput,
  type RideRateInput,
  rideReaches,
  type RideRequestInput,
  type RideSettings,
  type RideShare,
  type RideStatus,
  rideFare,
  VEHICLE_LABEL,
  VEHICLE_TYPES,
  type VehicleType,
} from '@dari/contracts';
import { minutesText, money, number } from '@dari/contracts/i18n';
import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { startOfDay } from '../../common/day';
import { holdsPermission } from '../../common/auth/staff-holding';
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { decodeCursor, toPage } from '../../common/pagination/cursor';
import { DB, type Database, type DbExecutor, type Transaction } from '../../infrastructure/database/database.module';
import { isUniqueViolation } from '../../infrastructure/database/pg-errors';
import { cashInPoints, drivers, rideDeclines, rideMessages, rides, users } from '../../infrastructure/database/schema';
import { RealtimePublisher } from '../../infrastructure/realtime/realtime.module';
import { CitiesService } from '../cities/cities.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../platform/audit.service';
import { SettingsService } from '../platform/settings.service';
import { LedgerService } from '../wallet/ledger.service';
import { ReferralService } from '../wallet/referral.service';
import { LoyaltyService } from '../loyalty/loyalty.service';

export const RIDE_SETTINGS_KEY = 'rides';
/** A driver whose app has not pinged for this long is not offered rides. */
const FRESH_SECONDS = 60;
/** Completed rides stay on the rider's screen this long for the rating. */
const RATE_WINDOW_MINUTES = 30;
/** Rider and driver can still call each other this long after the trip: things are left in cars. */
const LOST_ITEM_HOURS = 24;
/** Cars shown on the map before ordering, of each type. */
const CARS_SHOWN = 4;
/** Searching rides one round looks at. */
const BATCH = 50;
const MIN_TRIP_KM = 0.2;
const MAX_TRIP_KM = 150;

type RideRow = typeof rides.$inferSelect;
type DriverRow = typeof drivers.$inferSelect;
type Viewer = 'rider' | 'driver' | 'staff';

const iso = (d: Date | null) => d?.toISOString() ?? null;
const avg = (sum: number, count: number) => (count ? Math.round((sum / count) * 10) / 10 : null);
const vehicleOf = (d: DriverRow) => ({ type: d.vehicleType, make: d.make, model: d.model, color: d.color, plate: d.plate });
const planActive = (d: Pick<DriverRow, 'plan' | 'planExpiresAt'>) => !!d.plan && !!d.planExpiresAt && d.planExpiresAt > new Date();
const isFresh = (d: Pick<DriverRow, 'lastSeenAt'>) => !!d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < FRESH_SECONDS * 1000;
const pickupOf = (r: RideRow) => ({ text: r.pickupText, location: { lat: r.pickupLat, lng: r.pickupLng } });
const dropoffOf = (r: RideRow) => ({ text: r.dropoffText, location: { lat: r.dropoffLat, lng: r.dropoffLng } });
const placeOfDriver = (d: DriverRow): GeoPoint => ({ lat: d.lat!, lng: d.lng! });
const withDriver = (s: RideStatus) => (RIDE_DRIVER_ACTIVE_STATUSES as readonly RideStatus[]).includes(s);
/** A street's width: enough to see that cars are around, not where a driver stands. */
const blurred = (p: GeoPoint): GeoPoint => ({ lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 });
/** What a notification to the rider opens. */
const rideData = (rideId: string) => ({ rideId, href: `/rides/${rideId}` });
const insufficient = (e: unknown) => e instanceof AppError && e.code === 'INSUFFICIENT_BALANCE';

/**
 * Dari GO (docs/SUPER_APP.md §2): drivers, fixed admin-set fares, dispatch to the nearest first,
 * the trip from request to rating, and the money: the commission is held from the driver's
 * wallet on acceptance and becomes Dari's revenue on completion (released on cancellation).
 */
@Injectable()
export class RidesService {
  private readonly logger = new Logger(RidesService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly ledger: LedgerService,
    private readonly settings: SettingsService,
    private readonly cities: CitiesService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly referrals: ReferralService,
    private readonly loyalty: LoyaltyService,
  ) {}

  rideSettings(): Promise<RideSettings> {
    return this.settings.get(RIDE_SETTINGS_KEY, DEFAULT_RIDE_SETTINGS);
  }

  saveSettings(staff: AuthUser, value: RideSettings): Promise<RideSettings> {
    return this.settings.set(RIDE_SETTINGS_KEY, value, staff.id);
  }

  // ── Dispatch ─────────────────────────────────────────────────────────────────────────────────

  /** One round: booked rides start searching, old searches end, and drivers whose turn has come are told. */
  async tick(): Promise<void> {
    const s = await this.rideSettings();
    await this.expire(s);
    await this.tellDrivers(s);
  }

  /** Wakes the dispatcher without making the caller wait for its mistakes. */
  async wake(): Promise<void> {
    await this.tick().catch((err: unknown) => this.logger.error({ err }, 'ride dispatch round failed'));
  }

  /**
   * Booked-ahead rides start searching shortly before their time, unless the rider is already on
   * another ride (they then wait for the next round).
   */
  private async promoteScheduled(): Promise<void> {
    const due = await this.db
      .update(rides)
      .set({ status: 'searching', searchStartedAt: sql`now()` })
      .where(
        and(
          eq(rides.status, 'scheduled'),
          lte(rides.searchStartedAt, sql`now()`),
          sql`not exists (select 1 from ${rides} r2 where r2.rider_id = ${rides.riderId} and r2.status in ('searching', 'accepted', 'arrived', 'in_progress'))`,
        ),
      )
      .returning({ id: rides.id, riderId: rides.riderId })
      .catch((e: unknown) => {
        if (isUniqueViolation(e)) return [];
        throw e;
      });
    await this.notifications.notify(due.map((r) => ({ userId: r.riderId, type: 'ride.scheduled', title: 'حان موعد مشوارك', body: 'نبحث لك الآن عن سائق قريب.', data: rideData(r.id) })));
  }

  /** Rides nobody accepted in time end as `no_drivers` (on the clock, and on every read in between). */
  private async expire(s: RideSettings): Promise<void> {
    await this.promoteScheduled();
    const ended = await this.db
      .update(rides)
      .set({ status: 'no_drivers' })
      .where(and(eq(rides.status, 'searching'), lt(rides.searchStartedAt, sql`now() - make_interval(secs => ${s.timeoutSeconds})`)))
      .returning({ id: rides.id, riderId: rides.riderId });
    await this.notifications.notify(
      ended.map((r) => ({ userId: r.riderId, type: 'ride.no_drivers', title: 'لم نجد سائقاً متاحاً', body: 'أعد الطلب بلمسة، أو اختر نوع مركبة آخر.', data: rideData(r.id) })),
    );
  }

  /** Online, approved drivers of these types, seen recently and free of rides. */
  private freeDrivers(types: VehicleType[], db: DbExecutor = this.db): Promise<DriverRow[]> {
    return db
      .select()
      .from(drivers)
      .where(
        and(
          eq(drivers.status, 'approved'),
          eq(drivers.online, true),
          inArray(drivers.vehicleType, types),
          gt(drivers.lastSeenAt, sql`now() - make_interval(secs => ${FRESH_SECONDS})`),
          isNotNull(drivers.lat),
          isNotNull(drivers.lng),
          sql`not exists (select 1 from ${rides} r where r.driver_id = ${drivers.userId} and r.status in ('accepted', 'arrived', 'in_progress'))`,
        ),
      );
  }

  /**
   * Who may take each of these searching rides now: the nearest free driver first, then one more
   * every few seconds. Subscribers are a few seconds ahead of their turn.
   */
  private async reached(open: RideRow[], s: RideSettings, db: DbExecutor = this.db): Promise<{ ride: RideRow; driver: DriverRow; km: number }[]> {
    if (!open.length) return [];
    const free = await this.freeDrivers([...new Set(open.map((r) => r.vehicleType))], db);
    const declined = await db.select().from(rideDeclines).where(inArray(rideDeclines.rideId, open.map((r) => r.id)));
    const passed = new Set(declined.map((x) => x.rideId + x.driverId));
    return open.flatMap((ride) => {
      const age = (Date.now() - ride.searchStartedAt.getTime()) / 1000;
      return free
        .filter((d) => d.vehicleType === ride.vehicleType && d.userId !== ride.riderId && !passed.has(ride.id + d.userId))
        .map((driver) => ({ ride, driver, km: haversineKm(pickupOf(ride).location, placeOfDriver(driver)) }))
        .sort((a, b) => a.km - b.km)
        .filter(({ driver, km }, rank) => rideReaches(s, { ageSeconds: age - (planActive(driver) ? 0 : s.subscriberHeadStartSeconds), km, rank }));
    });
  }

  /** Rings each driver once, when a search reaches them. */
  private async tellDrivers(s: RideSettings): Promise<void> {
    const told = await this.db.transaction(async (tx) => {
      const open = await tx.select().from(rides).where(eq(rides.status, 'searching')).orderBy(rides.searchStartedAt).limit(BATCH).for('update', { skipLocked: true });
      const fresh = (await this.reached(open, s, tx)).filter(({ ride, driver }) => !ride.notifiedIds.includes(driver.userId));
      for (const [ride, list] of Map.groupBy(fresh, (x) => x.ride)) {
        await tx.update(rides).set({ notifiedIds: [...ride.notifiedIds, ...list.map((x) => x.driver.userId)] }).where(eq(rides.id, ride.id));
      }
      return fresh;
    });
    await this.notifications.nudge(
      told.map(({ ride, driver, km }) => ({
        userId: driver.userId,
        type: 'ride.offer',
        title: `مشوار قريب: ${money(ride.fare)}`,
        body: `من ${ride.pickupText}، يبعد عنك ${number(Math.round(km * 10) / 10)} كم`,
        data: { rideId: ride.id, href: '/drive' },
      })),
    );
  }

  /** What this driver may take now, nearest first. */
  private async offersFor(d: DriverRow, s: RideSettings): Promise<RideOffer[]> {
    const open = await this.db.select().from(rides).where(and(eq(rides.status, 'searching'), eq(rides.vehicleType, d.vehicleType))).orderBy(rides.searchStartedAt).limit(BATCH);
    const mine = (await this.reached(open, s)).filter((x) => x.driver.userId === d.userId).sort((a, b) => a.km - b.km);
    const ratings = await this.riderRatings(mine.map((x) => x.ride.riderId));
    return mine.map(({ ride: r, km }) => ({
      id: r.id,
      vehicleType: r.vehicleType,
      pickup: pickupOf(r),
      dropoff: dropoffOf(r),
      distanceKm: r.distanceKm,
      minutes: r.minutes,
      fare: r.fare,
      commission: commissionOf(r.fare, this.commissionBps(d, s)),
      payment: r.payment,
      pickupKm: Math.round(km * 10) / 10,
      riderRating: ratings.get(r.riderId) ?? null,
      note: r.note,
    }));
  }

  private commissionBps(d: Pick<DriverRow, 'plan' | 'planExpiresAt' | 'vehicleType'>, s: RideSettings): number {
    const standard = s.vehicles[d.vehicleType].commissionBps;
    if (!planActive(d)) return standard;
    const plan = s.plans.find((p) => p.id === d.plan);
    return plan ? Math.min(standard, plan.commissionBps) : standard;
  }

  private async riderRatings(ids: string[]): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rows = await this.db
      .select({ id: rides.riderId, avg: sql<number>`round(avg(${rides.riderRating})::numeric, 1)::float` })
      .from(rides)
      .where(and(inArray(rides.riderId, [...new Set(ids)]), sql`${rides.riderRating} is not null`))
      .groupBy(rides.riderId);
    return new Map(rows.map((r) => [r.id, r.avg]));
  }

  // ── Rider ────────────────────────────────────────────────────────────────────────────────────

  async quote(user: AuthUser, input: RideQuoteInput): Promise<RideQuote> {
    const s = await this.rideSettings();
    const trip = estimateTrip(input.pickup, input.dropoff, s);
    const types = VEHICLE_TYPES.filter((t) => s.vehicles[t].enabled);
    const near = (await this.freeDrivers(types))
      .map((d) => ({ type: d.vehicleType, at: placeOfDriver(d), km: haversineKm(input.pickup, placeOfDriver(d)) }))
      .filter((d) => d.km <= Math.max(...s.radiiKm))
      .sort((a, b) => a.km - b.km);
    const options = types.map((t) => {
      const cars = near.filter((d) => d.type === t);
      return {
        vehicleType: t,
        fare: rideFare(s.vehicles[t], trip, s.roundTo),
        nearby: cars.length,
        etaMinutes: cars[0] ? estimateTrip(cars[0].at, input.pickup, s).minutes : null,
        cars: cars.slice(0, CARS_SHOWN).map((d) => blurred(d.at)),
      };
    });
    const { balance } = await this.ledger.balance(this.db, { user: user.id });
    return { ...trip, options, walletBalance: balance };
  }

  async request(user: AuthUser, input: RideRequestInput): Promise<Ride> {
    const [prior] = await this.db.select().from(rides).where(and(eq(rides.riderId, user.id), eq(rides.key, input.key)));
    if (prior) return this.view(prior, 'rider');

    const s = await this.rideSettings();
    const pricing = s.vehicles[input.vehicleType];
    if (!pricing.enabled) throw new ValidationError(`${VEHICLE_LABEL[input.vehicleType]} غير متاح حالياً`);
    const trip = estimateTrip(input.pickup.location, input.dropoff.location, s);
    if (trip.distanceKm < MIN_TRIP_KM) throw new ValidationError('الوجهة قريبة جداً من نقطة الانطلاق');
    if (trip.distanceKm > MAX_TRIP_KM) throw new ValidationError('الوجهة أبعد من نطاق داري GO');
    const fare = rideFare(pricing, trip, s.roundTo);
    if (input.payment === 'wallet') {
      const { balance } = await this.ledger.balance(this.db, { user: user.id });
      if (balance < fare) throw new ConflictError(`رصيد محفظتك ${money(balance)} لا يكفي لأجرة ${money(fare)}`, 'INSUFFICIENT_BALANCE');
    }
    const scheduledAt = input.scheduledAt ?? null;
    if (scheduledAt) {
      const ahead = (scheduledAt.getTime() - Date.now()) / 60_000;
      if (ahead < RIDE_SCHEDULE.minMinutesAhead) throw new ValidationError(`الحجز المسبق قبل ${RIDE_SCHEDULE.minMinutesAhead} دقيقة على الأقل؛ للمشوار الآن لا تحدد موعداً`);
      if (ahead > RIDE_SCHEDULE.maxDaysAhead * 1440) throw new ValidationError(`الحجز المسبق حتى ${RIDE_SCHEDULE.maxDaysAhead} أيام فقط`);
      const [{ n }] = (await this.db
        .select({ n: sql<number>`count(*)::int` })
        .from(rides)
        .where(and(eq(rides.riderId, user.id), eq(rides.status, 'scheduled')))) as [{ n: number }];
      if (n >= RIDE_SCHEDULE.maxUpcoming) throw new ConflictError(`لديك ${RIDE_SCHEDULE.maxUpcoming} حجوزات قادمة؛ ألغِ أحدها أولاً`, 'TOO_MANY_SCHEDULED');
    }
    const city = await this.cities.getBySlug(input.city);
    await this.expire(s);
    let row: RideRow;
    try {
      [row] = (await this.db
        .insert(rides)
        .values({
          cityId: city.id,
          riderId: user.id,
          key: input.key,
          vehicleType: input.vehicleType,
          pickupText: input.pickup.text,
          pickupLat: input.pickup.location.lat,
          pickupLng: input.pickup.location.lng,
          dropoffText: input.dropoff.text,
          dropoffLat: input.dropoff.location.lat,
          dropoffLng: input.dropoff.location.lng,
          distanceKm: trip.distanceKm,
          minutes: trip.minutes,
          fare,
          commission: commissionOf(fare, pricing.commissionBps),
          payment: input.payment,
          note: input.note ?? null,
          pin: String(randomInt(0, 10000)).padStart(4, '0'),
          shareToken: randomBytes(12).toString('base64url'),
          ...(scheduledAt && {
            status: 'scheduled' as const,
            scheduledAt,
            searchStartedAt: new Date(scheduledAt.getTime() - RIDE_SCHEDULE.dispatchLeadMinutes * 60_000),
          }),
        })
        .returning()) as [RideRow];
    } catch (e) {
      if (isUniqueViolation(e)) {
        const [again] = await this.db.select().from(rides).where(and(eq(rides.riderId, user.id), eq(rides.key, input.key)));
        if (again) return this.view(again, 'rider');
        throw new ConflictError('لديك مشوار جارٍ بالفعل', 'RIDE_ACTIVE');
      }
      throw e;
    }
    if (scheduledAt) return this.view(row, 'rider');
    await this.wake();
    return this.view(row, 'rider');
  }

  private async rideFor(user: AuthUser, id: string): Promise<{ row: RideRow; viewer: Viewer }> {
    const [row] = await this.db.select().from(rides).where(eq(rides.id, id));
    if (!row) throw new NotFoundError('المشوار');
    if (row.riderId === user.id) return { row, viewer: 'rider' };
    if (row.driverId === user.id) return { row, viewer: 'driver' };
    if (hasPlatformPermission(user, 'rides.view')) return { row, viewer: 'staff' };
    throw new ForbiddenError();
  }

  async get(user: AuthUser, id: string): Promise<Ride> {
    await this.expire(await this.rideSettings());
    const { row, viewer } = await this.rideFor(user, id);
    return this.view(row, viewer === 'driver' ? 'driver' : 'rider');
  }

  /** The rider's live ride, or the one just finished and not yet rated. */
  async current(user: AuthUser): Promise<Ride | null> {
    await this.expire(await this.rideSettings());
    const [row] = await this.db
      .select()
      .from(rides)
      .where(
        and(
          eq(rides.riderId, user.id),
          sql`(${rides.status} in ('searching', 'accepted', 'arrived', 'in_progress') or (${rides.status} = 'completed' and ${rides.driverRating} is null and ${rides.completedAt} > now() - make_interval(mins => ${RATE_WINDOW_MINUTES})))`,
        ),
      )
      .orderBy(desc(rides.id))
      .limit(1);
    return row ? this.view(row, 'rider') : null;
  }

  /** The rider's booked-ahead rides, soonest first. */
  async upcoming(user: AuthUser): Promise<Ride[]> {
    await this.expire(await this.rideSettings());
    const rows = await this.db.select().from(rides).where(and(eq(rides.riderId, user.id), eq(rides.status, 'scheduled'))).orderBy(rides.scheduledAt);
    return this.views(rows, 'rider');
  }

  async history(user: AuthUser, as: 'rider' | 'driver', cursor: string | undefined, limit: number): Promise<Page<Ride>> {
    const after = cursor ? (decodeCursor<[string]>(cursor, 1)?.[0] ?? null) : null;
    const rows = await this.db
      .select()
      .from(rides)
      .where(and(eq(as === 'rider' ? rides.riderId : rides.driverId, user.id), after ? lt(rides.id, after) : undefined))
      .orderBy(desc(rides.id))
      .limit(limit + 1);
    const views = await this.views(rows, as);
    return toPage(views, limit, (v) => v, (v) => [v.id]);
  }

  async cancel(user: AuthUser, id: string, reason: string, asStaff = false): Promise<Ride> {
    const { row, viewer } = asStaff ? { row: await this.byId(id), viewer: 'staff' as const } : await this.rideFor(user, id);
    if (viewer === 'driver') return this.driverDrop(user, row, reason);
    const allowed: RideStatus[] = viewer === 'rider' ? ['scheduled', 'searching', 'accepted', 'arrived'] : ['scheduled', 'searching', 'accepted', 'arrived', 'in_progress'];
    const by: RideCanceller = viewer === 'rider' ? 'rider' : 'staff';
    const done = await this.db.transaction(async (tx) => {
      const [r] = await tx
        .update(rides)
        .set({ status: 'cancelled', cancelledAt: new Date(), cancelledBy: by, cancelReason: reason })
        .where(and(eq(rides.id, id), inArray(rides.status, allowed)))
        .returning();
      if (!r) throw new ConflictError('لا يمكن إلغاء المشوار في هذه المرحلة', 'RIDE_STATE');
      if (r.driverId) await this.releaseHold(tx, r, r.driverId);
      if (viewer === 'staff') await this.audit.record(tx, { actorId: user.id, action: 'ride.cancelled', entityType: 'ride', entityId: id, changes: { reason } });
      return r;
    });
    const notify = [
      ...(done.driverId ? [{ userId: done.driverId, type: 'ride.cancelled', title: 'أُلغي المشوار', body: reason, data: { rideId: id, href: '/drive' } }] : []),
      ...(viewer === 'staff' ? [{ userId: done.riderId, type: 'ride.cancelled', title: 'أُلغي مشوارك', body: reason, data: rideData(id) }] : []),
    ];
    await this.notifications.notify(notify);
    return this.view(done, viewer === 'staff' ? 'rider' : viewer);
  }

  private async byId(id: string): Promise<RideRow> {
    const [row] = await this.db.select().from(rides).where(eq(rides.id, id));
    if (!row) throw new NotFoundError('المشوار');
    return row;
  }

  async rate(user: AuthUser, id: string, input: RideRateInput): Promise<Ride> {
    const { row, viewer } = await this.rideFor(user, id);
    if (row.status !== 'completed') throw new ConflictError('التقييم بعد انتهاء الرحلة', 'RIDE_STATE');
    if (viewer === 'rider') {
      const updated = await this.db.transaction(async (tx) => {
        const [r] = await tx
          .update(rides)
          .set({ driverRating: input.stars, driverComment: input.comment ?? null })
          .where(and(eq(rides.id, id), isNull(rides.driverRating)))
          .returning();
        if (!r) throw new ConflictError('قيّمت هذه الرحلة سابقاً', 'ALREADY_RATED');
        await tx
          .update(drivers)
          .set({ ratingSum: sql`${drivers.ratingSum} + ${input.stars}`, ratingCount: sql`${drivers.ratingCount} + 1` })
          .where(eq(drivers.userId, r.driverId!));
        return r;
      });
      return this.view(updated, 'rider');
    }
    if (viewer !== 'driver') throw new ForbiddenError();
    const [r] = await this.db.update(rides).set({ riderRating: input.stars }).where(and(eq(rides.id, id), isNull(rides.riderRating))).returning();
    if (!r) throw new ConflictError('قيّمت هذا الراكب سابقاً', 'ALREADY_RATED');
    return this.view(r, 'driver');
  }

  /** Emergency: flags the ride and alerts every staff member who follows rides. */
  async sos(user: AuthUser, id: string): Promise<{ police: string; ambulance: string }> {
    const { row, viewer } = await this.rideFor(user, id);
    if (viewer === 'staff') throw new ForbiddenError();
    await this.db.update(rides).set({ sosAt: new Date() }).where(eq(rides.id, id));
    await this.audit.record(this.db, { actorId: user.id, action: 'ride.sos', entityType: 'ride', entityId: id, changes: { by: viewer, status: row.status } });
    const staff = await this.db.select({ id: users.id }).from(users).where(holdsPermission('rides.view'));
    const who = viewer === 'rider' ? 'الراكب' : 'السائق';
    await this.notifications.notify(
      staff.map((s) => ({ userId: s.id, type: 'ride.sos', title: `🚨 طوارئ في مشوار`, body: `${who} ضغط زر الطوارئ. تواصل فوراً.`, data: { rideId: id, href: `/admin/rides?ride=${id}` } })),
    );
    return { police: '112', ambulance: '110' };
  }

  // ── The conversation ─────────────────────────────────────────────────────────────────────────

  private async talkers(user: AuthUser, id: string): Promise<RideRow> {
    const r = await this.byId(id);
    if (r.riderId !== user.id && r.driverId !== user.id) throw new ForbiddenError();
    return r;
  }

  async messages(user: AuthUser, id: string): Promise<ChatMessage[]> {
    await this.talkers(user, id);
    const rows = await this.db
      .select({ m: rideMessages, name: users.name })
      .from(rideMessages)
      .innerJoin(users, eq(users.id, rideMessages.senderId))
      .where(eq(rideMessages.rideId, id))
      .orderBy(desc(rideMessages.id))
      .limit(100);
    return rows.reverse().map(({ m, name }) => ({ id: m.id, mine: m.senderId === user.id, sender: maskName(name), body: m.body, photoUrl: m.photoUrl, createdAt: m.createdAt.toISOString() }));
  }

  async say(user: AuthUser, id: string, input: ChatMessageInput): Promise<ChatMessage[]> {
    const r = await this.talkers(user, id);
    if (!r.driverId || !withDriver(r.status)) throw new ConflictError('المراسلة متاحة أثناء المشوار فقط', 'RIDE_STATE');
    await this.db.insert(rideMessages).values({ rideId: id, senderId: user.id, body: input.body, photoUrl: input.photoUrl ?? null });
    const toDriver = r.riderId === user.id;
    await this.notifications.nudge([
      {
        userId: toDriver ? r.driverId : r.riderId,
        type: 'ride.message',
        title: toDriver ? 'رسالة من الراكب' : 'رسالة من السائق',
        body: input.body || 'أرسل صورة',
        data: toDriver ? { rideId: id, href: '/drive' } : rideData(id),
      },
    ]);
    return this.messages(user, id);
  }

  /** Public live view of a trip, for whoever the rider shared the link with. */
  async shared(token: string): Promise<RideShare> {
    const [row] = await this.db.select().from(rides).where(eq(rides.shareToken, token));
    // The link dies an hour after the trip ends.
    const endedAt = row?.completedAt ?? row?.cancelledAt;
    if (!row || (endedAt && Date.now() - endedAt.getTime() > 3_600_000)) throw new NotFoundError('المشوار');
    const [rider] = await this.db.select({ name: users.name }).from(users).where(eq(users.id, row.riderId));
    const d = row.driverId ? await this.driverRow(row.driverId) : null;
    const [dn] = row.driverId ? await this.db.select({ name: users.name }).from(users).where(eq(users.id, row.driverId)) : [];
    const location = d && this.liveLocation(row, d);
    return {
      status: row.status,
      vehicleType: row.vehicleType,
      pickup: pickupOf(row),
      dropoff: dropoffOf(row),
      driver: d ? { name: maskName(dn?.name ?? null), vehicle: vehicleOf(d), location } : null,
      etaMinutes: this.eta(row, location, await this.rideSettings()),
      riderName: maskName(rider?.name ?? null),
      startedAt: iso(row.startedAt),
      completedAt: iso(row.completedAt),
    };
  }

  // ── Driver ───────────────────────────────────────────────────────────────────────────────────

  private async driverRow(userId: string, db: DbExecutor = this.db): Promise<DriverRow | null> {
    const [d] = await db.select().from(drivers).where(eq(drivers.userId, userId));
    return d ?? null;
  }

  async apply(user: AuthUser, input: DriverApplyInput): Promise<DriverHome> {
    const existing = await this.driverRow(user.id);
    if (existing && (existing.status === 'approved' || existing.status === 'suspended')) {
      throw new ConflictError('حسابك كسائق مسجّل؛ لتغيير المركبة تواصل مع الدعم', 'DRIVER_EXISTS');
    }
    try {
      await this.db
        .insert(drivers)
        .values({ userId: user.id, ...input, photoUrl: input.photoUrl ?? null, licenseUrl: input.licenseUrl ?? null })
        .onConflictDoUpdate({ target: drivers.userId, set: { ...input, photoUrl: input.photoUrl ?? null, licenseUrl: input.licenseUrl ?? null, status: 'pending', note: null } });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictError('رقم اللوحة مسجّل لسائق آخر', 'PLATE_TAKEN');
      throw e;
    }
    return this.home(user);
  }

  async home(user: AuthUser): Promise<DriverHome> {
    const s = await this.rideSettings();
    await this.expire(s);
    const d = await this.driverRow(user.id);
    const plans = s.plans.map((p) => ({ id: p.id, label: p.label, days: p.days, price: p.price, commissionBps: p.commissionBps }));
    if (!d) return { driver: null, offers: [], plans };
    const [active] = await this.db
      .select()
      .from(rides)
      .where(and(eq(rides.driverId, user.id), inArray(rides.status, [...RIDE_DRIVER_ACTIVE_STATUSES])));
    const wallet = await this.ledger.balance(this.db, { user: user.id });
    const [today] = await this.db
      .select({
        trips: sql<number>`count(*)::int`,
        fares: sql<number>`coalesce(sum(${rides.fare}), 0)::int`,
        commission: sql<number>`coalesce(sum(${rides.commission}), 0)::int`,
      })
      .from(rides)
      .where(and(eq(rides.driverId, user.id), eq(rides.status, 'completed'), gte(rides.completedAt, startOfDay())));
    const profile: DriverProfile = {
      status: d.status,
      note: d.note,
      vehicle: vehicleOf(d),
      photoUrl: d.photoUrl,
      licenseUrl: d.licenseUrl,
      online: d.online && isFresh(d),
      rating: avg(d.ratingSum, d.ratingCount),
      trips: d.trips,
      plan: planActive(d) ? d.plan : null,
      planExpiresAt: planActive(d) ? iso(d.planExpiresAt) : null,
      balance: wallet.balance,
      creditLimit: wallet.creditLimit,
      today: today ?? { trips: 0, fares: 0, commission: 0 },
      activeRide: active ? await this.view(active, 'driver') : null,
    };
    const offers = active || !profile.online ? [] : await this.offersFor(d, s);
    return { driver: profile, offers, plans };
  }

  /** Heartbeat from the driver app (every few seconds while online). */
  async ping(user: AuthUser, input: DriverPingInput): Promise<{ online: boolean }> {
    const d = await this.driverRow(user.id);
    if (!d) throw new NotFoundError('حساب السائق');
    if (input.online && d.status !== 'approved') throw new ForbiddenError(d.status === 'pending' ? 'حسابك قيد المراجعة' : 'حسابك كسائق غير مفعّل');
    const online = input.online ?? d.online;
    await this.db
      .update(drivers)
      .set({ lat: input.lat, lng: input.lng, lastSeenAt: new Date(), online: online && d.status === 'approved' })
      .where(eq(drivers.userId, user.id));
    const [active] = await this.db
      .select({ id: rides.id, riderId: rides.riderId })
      .from(rides)
      .where(and(eq(rides.driverId, user.id), inArray(rides.status, [...RIDE_DRIVER_ACTIVE_STATUSES])));
    if (active) {
      await this.realtime.publish([active.riderId], { type: 'ride.location', data: { rideId: active.id, lat: input.lat, lng: input.lng } }).catch(() => undefined);
    }
    return { online };
  }

  async decline(user: AuthUser, rideId: string): Promise<void> {
    await this.db.insert(rideDeclines).values({ rideId, driverId: user.id }).onConflictDoNothing();
    await this.wake();
  }

  /** Ending the shift needs no position: a phone that lost its GPS must still be able to stop. */
  async goOffline(user: AuthUser): Promise<DriverHome> {
    await this.db.update(drivers).set({ online: false }).where(eq(drivers.userId, user.id));
    return this.home(user);
  }

  /** First driver wins: the ride flips from `searching` atomically, and the commission is held from their wallet. */
  async accept(user: AuthUser, rideId: string): Promise<Ride> {
    const s = await this.rideSettings();
    await this.expire(s);
    const row = await this.db.transaction(async (tx) => {
      const d = await this.driverRow(user.id, tx);
      if (!d || d.status !== 'approved') throw new ForbiddenError('حسابك كسائق غير مفعّل');
      if (!d.online) throw new ConflictError('فعّل وضع الاتصال لاستقبال المشاوير', 'DRIVER_OFFLINE');
      const [ride] = await tx.select({ fare: rides.fare, riderId: rides.riderId }).from(rides).where(eq(rides.id, rideId));
      if (!ride) throw new NotFoundError('المشوار');
      if (ride.riderId === user.id) throw new ForbiddenError();
      const commission = commissionOf(ride.fare, this.commissionBps(d, s));
      let r: RideRow | undefined;
      try {
        [r] = await tx
          .update(rides)
          .set({ driverId: user.id, status: 'accepted', acceptedAt: new Date(), commission })
          .where(and(eq(rides.id, rideId), eq(rides.status, 'searching'), eq(rides.vehicleType, d.vehicleType)))
          .returning();
      } catch (e) {
        if (isUniqueViolation(e)) throw new ConflictError('لديك مشوار جارٍ', 'DRIVER_BUSY');
        throw e;
      }
      if (!r) throw new ConflictError('سبقك سائق آخر إلى هذا المشوار', 'RIDE_TAKEN');
      if (commission > 0) {
        try {
          await this.ledger.post(tx, {
            kind: 'commission',
            key: `ride:${r.id}:hold:${user.id}:${r.acceptedAt!.getTime()}`,
            ref: `ride:${r.id}`,
            createdById: user.id,
            lines: [
              { account: { user: user.id }, amount: -commission, memo: 'عمولة داري محجوزة · مشوار' },
              { account: { system: 'escrow' }, amount: commission },
            ],
          });
        } catch (e) {
          if (insufficient(e)) throw new ConflictError(`رصيد محفظتك لا يغطي عمولة المشوار (${money(commission)}). اشحن محفظتك أولاً.`, 'DRIVER_BALANCE');
          throw e;
        }
      }
      return r;
    });
    const { driver, etaMinutes } = await this.view(row, 'rider');
    const car = driver && [driver.vehicle.make, driver.vehicle.model, driver.vehicle.color].join(' ');
    await this.notifications.notify([
      {
        userId: row.riderId,
        type: 'ride.accepted',
        title: etaMinutes ? `السائق يصلك خلال ${minutesText(etaMinutes)}` : 'السائق في الطريق إليك',
        body: `${driver?.name ?? 'سائق داري'}: ${car}، اللوحة ${driver?.vehicle.plate}.`,
        data: rideData(row.id),
      },
    ]);
    return this.view(row, 'driver');
  }

  /** Driver steps: arrived → in progress (with the rider's PIN) → completed (money moves). */
  async advance(user: AuthUser, id: string, input: RideAdvanceInput): Promise<Ride> {
    const { row, viewer } = await this.rideFor(user, id);
    if (viewer !== 'driver') throw new ForbiddenError();
    const from: Record<RideAdvanceInput['status'], RideStatus> = { arrived: 'accepted', in_progress: 'arrived', completed: 'in_progress' };
    if (row.status !== from[input.status]) throw new ConflictError('خطوة غير متاحة الآن', 'RIDE_STATE');

    if (input.status === 'arrived' || input.status === 'in_progress') {
      if (input.status === 'in_progress' && input.pin !== row.pin) throw new ValidationError('رمز البدء غير صحيح؛ اطلبه من الراكب');
      const stamp = input.status === 'arrived' ? { arrivedAt: new Date() } : { startedAt: new Date() };
      const [r] = await this.db
        .update(rides)
        .set({ status: input.status, ...stamp })
        .where(and(eq(rides.id, id), eq(rides.status, from[input.status])))
        .returning();
      if (!r) throw new ConflictError('خطوة غير متاحة الآن', 'RIDE_STATE');
      const msg = input.status === 'arrived' ? { title: 'السائق وصل', body: `أعطه رمز البدء ${r.pin}.` } : { title: 'بدأت الرحلة', body: 'رحلة موفقة! يمكنك مشاركة رحلتك مع من تحب.' };
      await this.notifications.notify([{ userId: r.riderId, type: `ride.${input.status}`, ...msg, data: rideData(id) }]);
      return this.view(r, 'driver');
    }

    const change = row.payment === 'cash' ? (input.change ?? 0) : 0;
    const done = await this.db.transaction(async (tx) => {
      const [r] = await tx.select().from(rides).where(eq(rides.id, id)).for('update');
      if (r!.status !== 'in_progress') throw new ConflictError('خطوة غير متاحة الآن', 'RIDE_STATE');
      let payment = r!.payment;
      if (payment === 'wallet') {
        try {
          // Savepoint: a rider who spent their balance meanwhile pays cash instead.
          await tx.transaction((sp) =>
            this.ledger.post(sp, {
              kind: 'payment',
              key: `ride:${id}:fare`,
              ref: `ride:${id}`,
              createdById: user.id,
              lines: [
                { account: { user: r!.riderId }, amount: -r!.fare, memo: `مشوار داري GO · ${r!.dropoffText}` },
                { account: { user: user.id }, amount: r!.fare, memo: 'أجرة مشوار (محفظة)' },
              ],
            }),
          );
        } catch (e) {
          if (!insufficient(e)) throw e;
          payment = 'cash';
        }
      }
      if (r!.commission > 0) await this.settleHold(tx, r!, user.id);
      if (change > 0) {
        try {
          await this.ledger.post(tx, {
            kind: 'change',
            key: `ride:${id}:change`,
            ref: `ride:${id}`,
            createdById: user.id,
            lines: [
              { account: { user: user.id }, amount: -change, memo: 'فكة مشوار للراكب' },
              { account: { user: r!.riderId }, amount: change, memo: 'فكة مشوار داري GO' },
            ],
          });
        } catch (e) {
          if (insufficient(e)) throw new ConflictError('رصيد محفظتك لا يكفي لتحويل الفكة', 'DRIVER_BALANCE');
          throw e;
        }
      }
      const [u] = await tx.update(rides).set({ status: 'completed', completedAt: new Date(), payment, change }).where(eq(rides.id, id)).returning();
      await tx.update(drivers).set({ trips: sql`${drivers.trips} + 1` }).where(eq(drivers.userId, user.id));
      await this.referrals.qualify(tx, u!.riderId);
      await this.loyalty.earn(tx, u!.riderId, 'ride', { id, label: 'مشوار داري GO' }, u!.fare);
      return u!;
    });
    const body =
      done.payment === 'wallet'
        ? `دُفع ${money(done.fare)} من محفظتك. قيّم سائقك.`
        : `الأجرة ${money(done.fare)} نقداً${done.change ? `، وأُضيفت الفكة ${money(done.change)} لمحفظتك` : ''}. قيّم سائقك.`;
    await this.notifications.notify([{ userId: done.riderId, type: 'ride.completed', title: 'وصلت بالسلامة', body, data: rideData(id) }]);
    return this.view(done, 'driver');
  }

  /** The driver backs out before the trip starts: the ride goes back to searching (without them). */
  private async driverDrop(user: AuthUser, row: RideRow, reason: string): Promise<Ride> {
    if (row.status !== 'accepted' && row.status !== 'arrived') throw new ConflictError('لا يمكن الإلغاء بعد بدء الرحلة؛ تواصل مع الدعم', 'RIDE_STATE');
    const r = await this.db.transaction(async (tx) => {
      const [u] = await tx
        .update(rides)
        .set({ status: 'searching', driverId: null, acceptedAt: null, arrivedAt: null, searchStartedAt: new Date(), notifiedIds: [], commission: 0 })
        .where(and(eq(rides.id, row.id), eq(rides.driverId, user.id), inArray(rides.status, ['accepted', 'arrived'])))
        .returning();
      if (!u) throw new ConflictError('خطوة غير متاحة الآن', 'RIDE_STATE');
      await this.releaseHold(tx, row, user.id);
      await tx.insert(rideDeclines).values({ rideId: row.id, driverId: user.id }).onConflictDoNothing();
      await this.audit.record(tx, { actorId: user.id, action: 'ride.driver_dropped', entityType: 'ride', entityId: row.id, changes: { reason } });
      return u;
    });
    await this.notifications.notify([{ userId: r.riderId, type: 'ride.searching', title: 'نبحث لك عن سائق آخر', body: 'اعتذر السائق؛ مشوارك ما زال قائماً.', data: rideData(r.id) }]);
    await this.wake();
    return this.view(r, 'driver');
  }

  /** Commission held at acceptance goes back to the driver. */
  private async releaseHold(tx: Transaction, r: RideRow, driverId: string): Promise<void> {
    if (r.commission <= 0 || !r.acceptedAt) return;
    await this.ledger.post(tx, {
      kind: 'refund',
      key: `ride:${r.id}:release:${driverId}:${r.acceptedAt.getTime()}`,
      ref: `ride:${r.id}`,
      lines: [
        { account: { system: 'escrow' }, amount: -r.commission },
        { account: { user: driverId }, amount: r.commission, memo: 'إرجاع عمولة محجوزة · مشوار ملغى' },
      ],
    });
  }

  /** Commission held at acceptance becomes Dari's revenue. */
  private async settleHold(tx: Transaction, r: RideRow, driverId: string): Promise<void> {
    await this.ledger.post(tx, {
      kind: 'commission',
      key: `ride:${r.id}:commission`,
      ref: `ride:${r.id}`,
      createdById: driverId,
      lines: [
        { account: { system: 'escrow' }, amount: -r.commission },
        { account: { system: 'revenue' }, amount: r.commission, memo: `عمولة مشوار ${r.id}` },
      ],
    });
  }

  async subscribe(user: AuthUser, input: DriverSubscribeInput): Promise<DriverHome> {
    const s = await this.rideSettings();
    const plan = s.plans.find((p) => p.id === input.plan);
    if (!plan) throw new NotFoundError('الباقة');
    await this.db.transaction(async (tx) => {
      const [d] = await tx.select().from(drivers).where(eq(drivers.userId, user.id)).for('update');
      if (!d || d.status !== 'approved') throw new ForbiddenError('الاشتراك للسائقين المعتمدين');
      try {
        const r = await this.ledger.post(tx, {
          kind: 'subscription',
          key: `driver-plan:${user.id}:${input.key}`,
          createdById: user.id,
          lines: [
            { account: { user: user.id }, amount: -plan.price, memo: `اشتراك سائق ${plan.label}` },
            { account: { system: 'revenue' }, amount: plan.price, memo: `اشتراك سائق ${plan.label}` },
          ],
        });
        if (!r.posted) return;
      } catch (e) {
        if (insufficient(e)) throw new ConflictError(`رصيدك لا يكفي للاشتراك (${money(plan.price)})`, 'INSUFFICIENT_BALANCE');
        throw e;
      }
      // Renewing the same plan extends it; a different plan starts now.
      const from = d.plan === plan.id && planActive(d) ? d.planExpiresAt! : new Date();
      await tx
        .update(drivers)
        .set({ plan: plan.id, planExpiresAt: new Date(from.getTime() + plan.days * 86_400_000) })
        .where(eq(drivers.userId, user.id));
    });
    return this.home(user);
  }

  // ── Staff ────────────────────────────────────────────────────────────────────────────────────

  async drivers(status: DriverStatus | undefined): Promise<AdminDriver[]> {
    const rows = await this.db
      .select({ d: drivers, name: users.name, phone: users.phone })
      .from(drivers)
      .innerJoin(users, eq(users.id, drivers.userId))
      .where(status ? eq(drivers.status, status) : undefined)
      .orderBy(desc(drivers.createdAt))
      .limit(200);
    const balances = await Promise.all(rows.map((r) => this.ledger.balance(this.db, { user: r.d.userId })));
    return rows.map(({ d, name, phone }, i) => ({
      userId: d.userId,
      name,
      phone,
      status: d.status,
      note: d.note,
      vehicle: vehicleOf(d),
      photoUrl: d.photoUrl,
      licenseUrl: d.licenseUrl,
      online: d.online && isFresh(d),
      lastSeenAt: iso(d.lastSeenAt),
      rating: avg(d.ratingSum, d.ratingCount),
      trips: d.trips,
      plan: planActive(d) ? d.plan : null,
      planExpiresAt: planActive(d) ? iso(d.planExpiresAt) : null,
      balance: balances[i]!.balance,
      createdAt: d.createdAt.toISOString(),
    }));
  }

  /** Approval also lets the driver run cash rides (credit) and top up riders' wallets (cash-in point). */
  async review(staff: AuthUser, userId: string, input: DriverReviewInput): Promise<AdminDriver> {
    const s = await this.rideSettings();
    await this.db.transaction(async (tx) => {
      const [d] = await tx
        .update(drivers)
        .set({ status: input.status, note: input.note ?? null, reviewedById: staff.id, ...(input.status !== 'approved' && { online: false }) })
        .where(eq(drivers.userId, userId))
        .returning();
      if (!d) throw new NotFoundError('السائق');
      if (input.status === 'approved') {
        const { creditLimit } = await this.ledger.balance(tx, { user: userId });
        if (creditLimit < s.driverCreditLimit) await this.ledger.setCreditLimit(tx, { user: userId }, s.driverCreditLimit);
        await tx
          .insert(cashInPoints)
          .values({ userId, kind: 'driver', label: `سائق داري · ${d.plate}`, createdById: staff.id })
          .onConflictDoUpdate({ target: cashInPoints.userId, set: { active: true } });
      } else {
        await tx.update(cashInPoints).set({ active: false }).where(and(eq(cashInPoints.userId, userId), eq(cashInPoints.kind, 'driver')));
      }
      await this.audit.record(tx, { actorId: staff.id, action: `driver.${input.status}`, entityType: 'user', entityId: userId, changes: input });
    });
    const title = { approved: 'تم اعتمادك سائقاً في داري GO', rejected: 'لم يُقبل طلب الانضمام', suspended: 'تم إيقاف حسابك كسائق' }[input.status];
    await this.notifications.notify([{ userId, type: 'driver.review', title, body: input.note ?? (input.status === 'approved' ? 'فعّل وضع الاتصال وابدأ باستقبال المشاوير.' : 'تواصل مع الدعم للتفاصيل.'), data: { href: '/drive' } }]);
    return (await this.drivers(undefined)).find((d) => d.userId === userId)!;
  }

  async adminRides(status: RideStatus | undefined, cursor: string | undefined, limit: number): Promise<Page<AdminRide>> {
    await this.expire(await this.rideSettings());
    const after = cursor ? (decodeCursor<[string]>(cursor, 1)?.[0] ?? null) : null;
    const rows = await this.db
      .select({ r: rides, riderName: users.name, riderPhone: users.phone })
      .from(rides)
      .innerJoin(users, eq(users.id, rides.riderId))
      .where(and(status ? eq(rides.status, status) : undefined, after ? lt(rides.id, after) : undefined))
      .orderBy(desc(rides.id))
      .limit(limit + 1);
    const views = (await this.views(rows.map(({ r }) => r), 'rider')).map((ride, i): AdminRide => {
      const { pin: _pin, shareToken: _token, rider: _rider, myRating: _rating, ...v } = ride;
      const { r, riderName, riderPhone } = rows[i]!;
      return { ...v, rider: { name: riderName, phone: riderPhone }, commission: r.commission, riderRating: r.riderRating, driverRating: r.driverRating };
    });
    return toPage(views, limit, (v) => v, (v) => [v.id]);
  }

  async summary(): Promise<AdminRidesSummary> {
    await this.expire(await this.rideSettings());
    const since = startOfDay();
    const [t] = await this.db
      .select({
        requested: sql<number>`count(*)::int`,
        completed: sql<number>`count(*) filter (where ${rides.status} = 'completed')::int`,
        cancelled: sql<number>`count(*) filter (where ${rides.status} = 'cancelled')::int`,
        noDrivers: sql<number>`count(*) filter (where ${rides.status} = 'no_drivers')::int`,
        fares: sql<number>`coalesce(sum(${rides.fare}) filter (where ${rides.status} = 'completed'), 0)::int`,
        commission: sql<number>`coalesce(sum(${rides.commission}) filter (where ${rides.status} = 'completed'), 0)::int`,
      })
      .from(rides)
      .where(gte(rides.createdAt, since));
    const [d] = await this.db
      .select({
        approved: sql<number>`count(*) filter (where ${drivers.status} = 'approved')::int`,
        pending: sql<number>`count(*) filter (where ${drivers.status} = 'pending')::int`,
        online: sql<number>`count(*) filter (where ${drivers.online} and ${drivers.lastSeenAt} > now() - make_interval(secs => ${FRESH_SECONDS}))::int`,
        subscribed: sql<number>`count(*) filter (where ${drivers.planExpiresAt} > now())::int`,
      })
      .from(drivers);
    const [a] = await this.db
      .select({
        active: sql<number>`count(*) filter (where ${rides.status} in ('searching', 'accepted', 'arrived', 'in_progress'))::int`,
        sos: sql<number>`count(*) filter (where ${rides.sosAt} > now() - interval '1 day')::int`,
      })
      .from(rides);
    return { today: t!, drivers: d!, active: a!.active, sos: a!.sos };
  }

  // ── Views ────────────────────────────────────────────────────────────────────────────────────

  /** The driver's position is shared only while they are on the way or on the trip. */
  private liveLocation(r: RideRow, d: DriverRow): GeoPoint | null {
    return withDriver(r.status) && d.lat !== null && d.lng !== null ? { lat: d.lat, lng: d.lng } : null;
  }

  /** Minutes until the driver reaches the rider, then until they arrive. */
  private eta(r: RideRow, driverAt: GeoPoint | null, s: RideSettings): number | null {
    const next = r.status === 'accepted' ? pickupOf(r) : r.status === 'in_progress' ? dropoffOf(r) : null;
    return driverAt && next ? estimateTrip(driverAt, next.location, s).minutes : null;
  }

  private async view(r: RideRow, as: 'rider' | 'driver'): Promise<Ride> {
    return (await this.views([r], as))[0]!;
  }

  private async views(rows: RideRow[], as: 'rider' | 'driver'): Promise<Ride[]> {
    if (!rows.length) return [];
    const ids = [...new Set(rows.flatMap((r) => [r.riderId, ...(r.driverId ? [r.driverId] : [])]))];
    const [s, people, cars, ratings] = await Promise.all([
      this.rideSettings(),
      this.db.select({ id: users.id, name: users.name, phone: users.phone }).from(users).where(inArray(users.id, ids)),
      this.db.select().from(drivers).where(inArray(drivers.userId, ids)),
      as === 'driver' ? this.riderRatings(rows.map((r) => r.riderId)) : new Map<string, number>(),
    ]);
    const person = new Map(people.map((p) => [p.id, p]));
    const car = new Map(cars.map((d) => [d.userId, d]));
    return rows.map((r) => {
      const d = r.driverId ? car.get(r.driverId) : undefined;
      const location = d ? this.liveLocation(r, d) : null;
      const reachable = withDriver(r.status) || (r.completedAt !== null && Date.now() - r.completedAt.getTime() < LOST_ITEM_HOURS * 3_600_000);
      const base: Ride = {
        id: r.id,
        status: r.status,
        vehicleType: r.vehicleType,
        pickup: pickupOf(r),
        dropoff: dropoffOf(r),
        distanceKm: r.distanceKm,
        minutes: r.minutes,
        fare: r.fare,
        payment: r.payment,
        note: r.note,
        createdAt: r.createdAt.toISOString(),
        scheduledAt: iso(r.scheduledAt),
        acceptedAt: iso(r.acceptedAt),
        arrivedAt: iso(r.arrivedAt),
        startedAt: iso(r.startedAt),
        completedAt: iso(r.completedAt),
        cancelledAt: iso(r.cancelledAt),
        cancelledBy: r.cancelledBy,
        cancelReason: r.cancelReason,
        driver: d
          ? {
              name: person.get(d.userId)?.name ?? 'سائق داري',
              phone: reachable ? (person.get(d.userId)?.phone ?? '') : '',
              photoUrl: d.photoUrl,
              rating: avg(d.ratingSum, d.ratingCount),
              trips: d.trips,
              vehicle: vehicleOf(d),
              location,
            }
          : null,
        etaMinutes: this.eta(r, location, s),
        change: r.change,
        myRating: as === 'rider' ? r.driverRating : r.riderRating,
        sos: !!r.sosAt,
        ...(r.status === 'searching' && { searchEndsIn: Math.max(0, Math.round(s.timeoutSeconds - (Date.now() - r.searchStartedAt.getTime()) / 1000)) }),
      };
      if (as === 'rider') return { ...base, pin: r.pin, shareToken: r.shareToken };
      const rider = person.get(r.riderId);
      return {
        ...base,
        commission: r.commission,
        // Phone only while the driver is on the job.
        rider: { name: maskName(rider?.name ?? null), phone: withDriver(r.status) ? (rider?.phone ?? '') : '', rating: ratings.get(r.riderId) ?? null },
      };
    });
  }
}

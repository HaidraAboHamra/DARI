import { Inject, Injectable } from '@nestjs/common';
import { type ExecutiveKpis, type ExecutiveOverview, type OverviewRangeQuery, RIDE_ACTIVE_STATUSES, type Vertical } from '@dari/contracts';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { DB_READ, type Database } from '../../infrastructure/database/database.module';
import { businesses, drivers, orders, orderStatusHistory, planPayments, rides, users } from '../../infrastructure/database/schema';
import { type DayRange, dayOf, eachDay, resolveRange, todayInCity, within } from './range';
import { ACTIVE_ORDER, CANCELLED, COMPLETED } from './order-groups';

const int = (v: unknown) => Number(v ?? 0);

/** The executive dashboard: one period against the one before it, every number from the live tables. */
@Injectable()
export class OverviewService {
  constructor(@Inject(DB_READ) private readonly db: Database) {}

  /** `people`: whether the asker may see phone numbers. */
  async overview(q: OverviewRangeQuery, people: boolean): Promise<ExecutiveOverview> {
    const { current, previous } = resolveRange(q);
    const [cur, prev, series, byVertical, topMerchants, topDrivers, cancellations, now] = await Promise.all([
      this.kpis(current),
      this.kpis(previous),
      this.series(current),
      this.byVertical(current),
      this.topMerchants(current),
      this.topDrivers(current),
      this.cancellations(current),
      current.to === todayInCity() ? this.now() : Promise.resolve(null),
    ]);
    return {
      from: current.from,
      to: current.to,
      previousFrom: previous.from,
      previousTo: previous.to,
      current: cur,
      previous: prev,
      series,
      byVertical,
      topMerchants,
      topDrivers: people ? topDrivers : topDrivers.map((x) => ({ ...x, phone: '' })),
      cancellations,
      now,
    };
  }

  async kpis(r: DayRange): Promise<ExecutiveKpis> {
    const done = inArray(orders.status, [...COMPLETED]);
    const [[o], [rd], [subs], [fresh], [delivery], loyalty] = await Promise.all([
      this.db
        .select({
          orders: sql<number>`count(*)::int`,
          completed: sql<number>`count(*) filter (where ${done})::int`,
          cancelled: sql<number>`count(*) filter (where ${inArray(orders.status, [...CANCELLED])})::int`,
          gmv: sql<string>`coalesce(sum(${orders.total}) filter (where ${done}), 0)`,
          commission: sql<string>`coalesce(sum(${orders.commission}) filter (where ${done}), 0)`,
          merchants: sql<number>`count(distinct ${orders.businessId}) filter (where ${done})::int`,
        })
        .from(orders)
        .where(within(orders.createdAt, r)),
      this.db
        .select({
          rides: sql<number>`count(*) filter (where ${rides.status} <> 'scheduled')::int`,
          completed: sql<number>`count(*) filter (where ${rides.status} = 'completed')::int`,
          cancelled: sql<number>`count(*) filter (where ${rides.status} in ('cancelled', 'no_drivers'))::int`,
          fares: sql<string>`coalesce(sum(${rides.fare}) filter (where ${rides.status} = 'completed'), 0)`,
          commission: sql<string>`coalesce(sum(${rides.commission}) filter (where ${rides.status} = 'completed'), 0)`,
        })
        .from(rides)
        .where(within(rides.createdAt, r)),
      this.db.select({ n: sql<string>`coalesce(sum(${planPayments.amount}), 0)` }).from(planPayments).where(within(planPayments.createdAt, r)),
      this.db.select({ n: sql<number>`count(*)::int` }).from(users).where(and(eq(users.role, 'citizen'), within(users.createdAt, r))),
      this.db
        .select({ minutes: sql<string | null>`avg(extract(epoch from ${orderStatusHistory.createdAt} - ${orders.createdAt}) / 60)` })
        .from(orders)
        .innerJoin(orderStatusHistory, and(eq(orderStatusHistory.orderId, orders.id), eq(orderStatusHistory.toStatus, 'delivered')))
        .where(within(orders.createdAt, r)),
      this.db.execute<{ active: number; repeat: number }>(sql`
        select count(*)::int as active, count(*) filter (where n > 1)::int as repeat from (
          select uid, count(*) as n from (
            select ${orders.customerId} as uid from ${orders} where ${done} and ${within(orders.createdAt, r)}
            union all
            select ${rides.riderId} from ${rides} where ${rides.status} = 'completed' and ${within(rides.createdAt, r)}
          ) e group by uid
        ) c`),
    ]);
    const active = loyalty.rows[0]?.active ?? 0;
    const revenue = { orders: int(o!.commission), rides: int(rd!.commission), subscriptions: int(subs!.n), total: 0 };
    revenue.total = revenue.orders + revenue.rides + revenue.subscriptions;
    return {
      gmv: int(o!.gmv),
      revenue,
      orders: o!.orders,
      completed: o!.completed,
      cancelled: o!.cancelled,
      aov: o!.completed ? Math.round(int(o!.gmv) / o!.completed) : 0,
      avgDeliveryMinutes: delivery?.minutes == null ? null : Math.round(Number(delivery.minutes)),
      rides: rd!.rides,
      ridesCompleted: rd!.completed,
      ridesCancelled: rd!.cancelled,
      rideGmv: int(rd!.fares),
      newCustomers: fresh!.n,
      activeCustomers: active,
      repeatRate: active ? (loyalty.rows[0]?.repeat ?? 0) / active : 0,
      activeMerchants: o!.merchants,
    };
  }

  private async series(r: DayRange): Promise<ExecutiveOverview['series']> {
    const od = dayOf(orders.createdAt);
    const rdDay = dayOf(rides.createdAt);
    const done = inArray(orders.status, [...COMPLETED]);
    const [o, rd] = await Promise.all([
      this.db
        .select({
          day: od,
          orders: sql<number>`count(*)::int`,
          gmv: sql<string>`coalesce(sum(${orders.total}) filter (where ${done}), 0)`,
          revenue: sql<string>`coalesce(sum(${orders.commission}) filter (where ${done}), 0)`,
        })
        .from(orders)
        .where(within(orders.createdAt, r))
        .groupBy(od),
      this.db
        .select({
          day: rdDay,
          rides: sql<number>`count(*) filter (where ${rides.status} = 'completed')::int`,
          revenue: sql<string>`coalesce(sum(${rides.commission}) filter (where ${rides.status} = 'completed'), 0)`,
        })
        .from(rides)
        .where(within(rides.createdAt, r))
        .groupBy(rdDay),
    ]);
    const om = new Map(o.map((x) => [x.day, x]));
    const rm = new Map(rd.map((x) => [x.day, x]));
    return eachDay(r).map((day) => ({
      day,
      orders: om.get(day)?.orders ?? 0,
      gmv: int(om.get(day)?.gmv),
      rides: rm.get(day)?.rides ?? 0,
      revenue: int(om.get(day)?.revenue) + int(rm.get(day)?.revenue),
    }));
  }

  private async byVertical(r: DayRange): Promise<ExecutiveOverview['byVertical']> {
    const rows = await this.db
      .select({
        vertical: businesses.vertical,
        orders: sql<number>`count(*)::int`,
        gmv: sql<string>`coalesce(sum(${orders.total}) filter (where ${inArray(orders.status, [...COMPLETED])}), 0)`,
      })
      .from(orders)
      .innerJoin(businesses, eq(businesses.id, orders.businessId))
      .where(within(orders.createdAt, r))
      .groupBy(businesses.vertical)
      .orderBy(desc(sql`count(*)`));
    return rows.map((x) => ({ vertical: x.vertical as Vertical, orders: x.orders, gmv: int(x.gmv) }));
  }

  private async topMerchants(r: DayRange): Promise<ExecutiveOverview['topMerchants']> {
    const gmv = sql<string>`sum(${orders.total})`;
    const rows = await this.db
      .select({ id: businesses.id, name: businesses.name, slug: businesses.slug, orders: sql<number>`count(*)::int`, gmv, commission: sql<string>`sum(${orders.commission})` })
      .from(orders)
      .innerJoin(businesses, eq(businesses.id, orders.businessId))
      .where(and(inArray(orders.status, [...COMPLETED]), within(orders.createdAt, r)))
      .groupBy(businesses.id)
      .orderBy(desc(gmv))
      .limit(8);
    return rows.map((x) => ({ ...x, gmv: int(x.gmv), commission: int(x.commission) }));
  }

  private async topDrivers(r: DayRange): Promise<ExecutiveOverview['topDrivers']> {
    const n = sql<number>`count(*)::int`;
    const rows = await this.db
      .select({
        id: users.id,
        name: users.name,
        phone: users.phone,
        rides: n,
        fares: sql<string>`sum(${rides.fare})`,
        rating: sql<string | null>`avg(${rides.driverRating})`,
      })
      .from(rides)
      .innerJoin(users, eq(users.id, rides.driverId))
      .where(and(eq(rides.status, 'completed'), within(rides.createdAt, r)))
      .groupBy(users.id)
      .orderBy(desc(n))
      .limit(8);
    return rows.map((x) => ({ ...x, fares: int(x.fares), rating: x.rating == null ? null : Math.round(Number(x.rating) * 10) / 10 }));
  }

  private async cancellations(r: DayRange): Promise<ExecutiveOverview['cancellations']> {
    const reason = sql<string>`coalesce(nullif(trim(${orderStatusHistory.reason}), ''), case when ${orderStatusHistory.toStatus} = 'rejected' then 'رفضه المتجر' else 'بدون سبب' end)`;
    const rows = await this.db
      .select({ reason, count: sql<number>`count(*)::int` })
      .from(orderStatusHistory)
      .where(and(inArray(orderStatusHistory.toStatus, [...CANCELLED]), within(orderStatusHistory.createdAt, r)))
      .groupBy(reason)
      .orderBy(desc(sql`count(*)`))
      .limit(6);
    return rows;
  }

  private async now(): Promise<ExecutiveOverview['now']> {
    const [[d], [rd], [o]] = await Promise.all([
      this.db.select({ n: sql<number>`count(*)::int` }).from(drivers).where(and(eq(drivers.online, true), gte(drivers.lastSeenAt, sql`now() - interval '15 minutes'`))),
      this.db.select({ n: sql<number>`count(*)::int` }).from(rides).where(inArray(rides.status, [...RIDE_ACTIVE_STATUSES])),
      this.db.select({ n: sql<number>`count(*)::int` }).from(orders).where(inArray(orders.status, [...ACTIVE_ORDER])),
    ]);
    return { driversOnline: d!.n, ridesActive: rd!.n, ordersActive: o!.n };
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { hasPlatformPermission, type LiveAlert, type LiveOps, type LivePoint, OPS_THRESHOLDS, type Place, RIDE_ACTIVE_STATUSES, RIDE_DRIVER_ACTIVE_STATUSES } from '@dari/contracts';
import { and, asc, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../../common/auth/auth-user';
import { DB_READ, type Database } from '../../infrastructure/database/database.module';
import { businesses, deliveryTasks, drivers, orders, rides, users } from '../../infrastructure/database/schema';

/** Upper bounds per layer: the map stays responsive whatever the city's size. */
const MAX_DRIVERS = 2000;
const MAX_RIDES = 1000;
const MAX_DELIVERIES = 1000;
const minutesSince = (d: Date) => Math.max(0, Math.round((Date.now() - d.getTime()) / 60_000));

function point(p: Place | null | undefined): LivePoint | null {
  return p?.location ? { lat: p.location.lat, lng: p.location.lng, text: p.text } : null;
}

/** The operations desk's live picture: who is on the road, what is moving, and what is going wrong. */
@Injectable()
export class LiveService {
  constructor(@Inject(DB_READ) private readonly db: Database) {}

  async live(user: AuthUser): Promise<LiveOps> {
    const seeRides = hasPlatformPermission(user, 'rides.view');
    const seeOrders = hasPlatformPermission(user, 'orders.view');
    const [driverRows, rideRows, deliveryRows, pendingOrders] = await Promise.all([
      seeRides ? this.drivers() : [],
      seeRides ? this.rides() : [],
      seeOrders ? this.deliveries() : [],
      seeOrders ? this.pendingOrders() : [],
    ]);

    const busyIds = new Set(rideRows.filter((r) => r.driverId && (RIDE_DRIVER_ACTIVE_STATUSES as readonly string[]).includes(r.status)).map((r) => r.driverId!));
    const driversOut = driverRows.map((d) => ({ ...d, busy: busyIds.has(d.id) }));
    const delayed = deliveryRows.filter((d) => d.delayed);
    const unassigned = deliveryRows.filter((d) => d.status === 'requested');
    const searching = rideRows.filter((r) => r.status === 'searching');
    const sos = rideRows.filter((r) => r.sos);

    const alerts: LiveAlert[] = [
      ...sos.map((r) => ({ kind: 'sos' as const, text: `استغاثة في مشوار ${r.rider}`, href: `/admin/rides`, minutes: r.minutes })),
      ...delayed.map((d) => ({ kind: 'delayed' as const, text: `الطلب ${d.orderNumber ?? ''} متأخر (${d.minutes} د)`, href: d.orderId ? `/admin/orders/${d.orderId}` : '/admin/orders', minutes: d.minutes })),
      ...pendingOrders.map((o) => ({ kind: 'pending' as const, text: `${o.business} لم يقبل الطلب ${o.number} منذ ${o.minutes} د`, href: `/admin/orders/${o.id}`, minutes: o.minutes })),
      ...unassigned
        .filter((d) => d.minutes >= OPS_THRESHOLDS.pendingMinutes)
        .map((d) => ({ kind: 'unassigned' as const, text: `توصيل ${d.orderNumber ?? ''} بلا مندوب منذ ${d.minutes} د`, href: d.orderId ? `/admin/orders/${d.orderId}` : '/admin/orders', minutes: d.minutes })),
      ...searching.filter((r) => r.minutes >= 5).map((r) => ({ kind: 'searching' as const, text: `${r.rider} ينتظر سائقاً منذ ${r.minutes} د`, href: '/admin/rides', minutes: r.minutes })),
    ];
    const rank: Record<LiveAlert['kind'], number> = { sos: 0, delayed: 1, pending: 2, unassigned: 3, searching: 4 };
    alerts.sort((a, b) => rank[a.kind] - rank[b.kind] || b.minutes - a.minutes);

    return {
      at: new Date().toISOString(),
      counts: {
        driversOnline: driversOut.length,
        driversBusy: driversOut.filter((d) => d.busy).length,
        driversAvailable: driversOut.filter((d) => !d.busy).length,
        ridesSearching: searching.length,
        ridesActive: rideRows.length - searching.length,
        ordersPending: pendingOrders.length,
        ordersActive: deliveryRows.length,
        deliveriesUnassigned: unassigned.length,
        ordersDelayed: delayed.length,
        sos: sos.length,
      },
      drivers: driversOut,
      rides: rideRows,
      deliveries: deliveryRows,
      alerts: alerts.slice(0, 50),
    };
  }

  private async drivers() {
    const rows = await this.db
      .select({ id: users.id, name: users.name, phone: users.phone, vehicleType: drivers.vehicleType, plate: drivers.plate, lat: drivers.lat, lng: drivers.lng, lastSeenAt: drivers.lastSeenAt })
      .from(drivers)
      .innerJoin(users, eq(users.id, drivers.userId))
      .where(
        and(
          eq(drivers.status, 'approved'),
          eq(drivers.online, true),
          isNotNull(drivers.lat),
          gte(drivers.lastSeenAt, sql`now() - make_interval(mins => ${OPS_THRESHOLDS.driverStaleMinutes})`),
        ),
      )
      .limit(MAX_DRIVERS);
    return rows.map((d) => ({ ...d, lat: d.lat!, lng: d.lng!, lastSeenAt: d.lastSeenAt!.toISOString() }));
  }

  private async rides() {
    const rider = alias(users, 'rider');
    const driver = alias(users, 'driver');
    const rows = await this.db
      .select({ r: rides, riderName: rider.name, riderPhone: rider.phone, driverName: driver.name, driverPhone: driver.phone })
      .from(rides)
      .innerJoin(rider, eq(rider.id, rides.riderId))
      .leftJoin(driver, eq(driver.id, rides.driverId))
      .where(inArray(rides.status, [...RIDE_ACTIVE_STATUSES]))
      .orderBy(asc(rides.createdAt))
      .limit(MAX_RIDES);
    return rows.map(({ r, riderName, riderPhone, driverName, driverPhone }) => ({
      id: r.id,
      status: r.status,
      vehicleType: r.vehicleType,
      rider: riderName ?? riderPhone,
      driver: r.driverId ? (driverName ?? driverPhone) : null,
      driverId: r.driverId,
      pickup: { lat: r.pickupLat, lng: r.pickupLng, text: r.pickupText },
      dropoff: { lat: r.dropoffLat, lng: r.dropoffLng, text: r.dropoffText },
      fare: r.fare,
      sos: r.sosAt !== null,
      minutes: minutesSince(r.acceptedAt ?? r.searchStartedAt),
    }));
  }

  private async deliveries() {
    const courier = alias(users, 'courier');
    const rows = await this.db
      .select({ t: deliveryTasks, number: orders.number, orderAt: orders.createdAt, business: businesses.name, courierName: courier.name, courierPhone: courier.phone })
      .from(deliveryTasks)
      .leftJoin(orders, eq(orders.id, deliveryTasks.orderId))
      .leftJoin(businesses, eq(businesses.id, orders.businessId))
      .leftJoin(courier, eq(courier.id, deliveryTasks.courierId))
      .where(inArray(deliveryTasks.status, ['requested', 'assigned', 'picked_up']))
      .orderBy(asc(deliveryTasks.createdAt))
      .limit(MAX_DELIVERIES);
    return rows.map(({ t, number, orderAt, business, courierName, courierPhone }) => {
      const minutes = minutesSince(orderAt ?? t.createdAt);
      return {
        id: t.id,
        orderId: t.orderId,
        orderNumber: number,
        status: t.status,
        business,
        courier: t.courierId ? (courierName ?? courierPhone) : null,
        pickup: point(t.pickup),
        dropoff: point(t.dropoff),
        minutes,
        delayed: minutes >= OPS_THRESHOLDS.delayedMinutes,
      };
    });
  }

  private async pendingOrders() {
    const rows = await this.db
      .select({ id: orders.id, number: orders.number, createdAt: orders.createdAt, business: businesses.name })
      .from(orders)
      .innerJoin(businesses, eq(businesses.id, orders.businessId))
      .where(and(eq(orders.status, 'pending'), sql`${orders.createdAt} < now() - make_interval(mins => ${OPS_THRESHOLDS.pendingMinutes})`))
      .orderBy(asc(orders.createdAt))
      .limit(200);
    return rows.map((o) => ({ ...o, minutes: minutesSince(o.createdAt) }));
  }
}

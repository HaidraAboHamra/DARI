import {
  type CourierStep,
  type CourierTask,
  type DeliveryCourier,
  deliveryEta,
  type DeliveryTask,
  type GeoPoint,
  isLiveDelivery,
  maskName,
  needsDeliveryCode,
  payAtPickup,
} from '@dari/contracts';
import { eq, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../infrastructure/database/database.module';
import { couriers, deliveryTasks, users } from '../../infrastructure/database/schema';

export type TaskRow = typeof deliveryTasks.$inferSelect;
export type CourierRow = typeof couriers.$inferSelect;
/** A task with whoever carries it (a shop's own courier has no Dari profile). */
export interface TaskJoined {
  t: TaskRow;
  c: CourierRow | null;
  courierName: string | null;
  courierPhone: string | null;
}

const iso = (d: Date | null) => d?.toISOString() ?? null;
export const average = (sum: number, count: number) => (count ? Math.round((sum / count) * 10) / 10 : null);

/** Where the bearer was last seen on this delivery. */
function bearerAt(t: TaskRow, c: CourierRow | null): { location: GeoPoint | null; seenAt: Date | null } {
  if (t.status !== 'assigned' && t.status !== 'picked_up') return { location: null, seenAt: null };
  if (t.courierLat !== null && t.courierLng !== null) return { location: { lat: t.courierLat, lng: t.courierLng }, seenAt: t.courierSeenAt };
  if (c?.lat != null && c.lng != null) return { location: { lat: c.lat, lng: c.lng }, seenAt: c.lastSeenAt };
  return { location: null, seenAt: null };
}

export function etaOf(t: TaskRow, c: CourierRow | null): number | null {
  return deliveryEta({
    status: t.status,
    readyAt: t.readyAt,
    pickup: t.pickup.location ?? null,
    dropoff: t.dropoff.location ?? null,
    courier: t.courierId ? { location: bearerAt(t, c).location, vehicle: c?.vehicle ?? null } : null,
    arrivedAt: t.arrivedDropoffAt,
  });
}

export function courierCard({ t, c, courierName, courierPhone }: TaskJoined, withPhone: boolean): DeliveryCourier | null {
  if (!t.courierId) return null;
  const at = bearerAt(t, c);
  return {
    id: t.courierId,
    name: maskName(courierName),
    phone: withPhone && isLiveDelivery(t.status) ? courierPhone : null,
    photoUrl: c?.photoUrl ?? null,
    vehicle: c?.vehicle ?? null,
    plate: c?.plate ?? null,
    rating: c ? average(c.ratingSum, c.ratingCount) : null,
    trips: c?.trips ?? 0,
    location: at.location,
    seenAt: iso(at.seenAt),
  };
}

export function taskView(row: TaskJoined, viewer: 'requester' | 'other' = 'other'): DeliveryTask {
  const { t, c } = row;
  return {
    id: t.id,
    number: t.number,
    type: t.type,
    status: t.status,
    provider: t.provider,
    orderId: t.orderId,
    pickup: t.pickup,
    dropoff: t.dropoff,
    itemDescription: t.itemDescription,
    notes: t.notes,
    fee: t.fee,
    payment: t.payment,
    payer: t.payer,
    collect: t.collect,
    budget: t.budget,
    receipt: t.receiptAmount === null ? null : { amount: t.receiptAmount, url: t.receiptUrl, pending: t.receiptPending },
    courierId: t.courierId,
    courier: courierCard(row, true),
    etaMinutes: etaOf(t, c),
    scheduledFor: iso(t.scheduledFor),
    readyAt: iso(t.readyAt),
    assignedAt: iso(t.assignedAt),
    arrivedPickupAt: iso(t.arrivedPickupAt),
    pickedUpAt: iso(t.pickedUpAt),
    arrivedDropoffAt: iso(t.arrivedDropoffAt),
    completedAt: iso(t.completedAt),
    needsCode: needsDeliveryCode(t),
    ...(viewer === 'requester' && { code: t.code, trackToken: t.trackToken }),
    rating: t.rating,
    failReason: t.failReason,
    cancelReason: t.cancelReason,
    createdAt: t.createdAt.toISOString(),
  };
}

export interface TaskParties {
  shop: { name: string; phone: string | null } | null;
  customer: { name: string | null; phone: string; verified: boolean };
  items: { name: string; quantity: number; details: string | null }[];
}

function nextSteps(t: TaskRow): CourierStep[] {
  if (t.status === 'assigned') return [...(t.arrivedPickupAt ? [] : (['arrived_pickup'] as const)), 'picked_up', ...(t.orderId ? [] : (['failed'] as const))];
  if (t.status === 'picked_up') return [...(t.arrivedDropoffAt ? [] : (['arrived_dropoff'] as const)), 'delivered', 'failed'];
  return [];
}

export function courierTaskView(row: TaskJoined, p: TaskParties): CourierTask {
  const { t } = row;
  return {
    ...taskView(row),
    shop: p.shop,
    customer: { name: p.customer.name ?? 'زبون داري', phone: isLiveDelivery(t.status) ? p.customer.phone : null, verified: p.customer.verified },
    items: p.items,
    payAtPickup: t.provider === 'dari' ? payAtPickup({ payment: t.payment, isOrder: t.orderId !== null, goods: t.goods }, t.cashMode ?? 'pay_on_pickup') : 0,
    commission: t.commission,
    earn: t.fee - t.commission,
    distanceKm: t.distanceKm,
    nextSteps: nextSteps(t),
  };
}

/** Tasks joined with their couriers, ready for a `where`. */
export function tasksWithCourier(db: DbExecutor) {
  return db
    .select({ t: deliveryTasks, c: couriers, courierName: users.name, courierPhone: users.phone })
    .from(deliveryTasks)
    .leftJoin(users, eq(users.id, deliveryTasks.courierId))
    .leftJoin(couriers, eq(couriers.userId, deliveryTasks.courierId));
}

/**
 * What a courier already carries and owes. Outer columns are spelled out: inside select fields
 * Drizzle drops the table name, and a correlated subquery would bind to the wrong table.
 */
export const courierLoad = {
  active: sql<number>`(select count(*)::int from delivery_tasks x where x.courier_id = "couriers"."user_id" and x.status in ('assigned', 'picked_up'))`,
  owing: sql<number>`(select coalesce(sum(case
      when x.payment <> 'cash' or x.provider <> 'dari' then 0
      when x.order_id is not null and coalesce(x.cash_mode, "couriers"."cash_mode") = 'carry_cash' then greatest(0, x.collect - x.fee + x.commission)
      else x.commission end), 0)::float8
    from delivery_tasks x where x.courier_id = "couriers"."user_id" and x.status in ('assigned', 'picked_up'))`,
  balance: sql<number>`coalesce((select w.balance::float8 from wallet_accounts w where w.owner_type = 'user' and w.owner_id = "couriers"."user_id"), 0)`,
};

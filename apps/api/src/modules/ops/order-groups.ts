import type { OrderStatus } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { orders } from '../../infrastructure/database/schema';

export const COMPLETED = ['delivered', 'picked_up'] as const satisfies readonly OrderStatus[];
export const CANCELLED = ['cancelled', 'rejected'] as const satisfies readonly OrderStatus[];
export const ACTIVE_ORDER = ['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery'] as const satisfies readonly OrderStatus[];
export const IN_PROGRESS = ['accepted', 'preparing', 'ready', 'out_for_delivery'] as const satisfies readonly OrderStatus[];
/** Orders staff may still cancel (the merchant has not handed them over yet, or delivery is under way). */
export const CANCELLABLE: readonly OrderStatus[] = ACTIVE_ORDER;

/** An order for later counts as waiting only from an hour before its time. */
const LEAD_MINUTES = 60;
export const waitingSince = (o: { createdAt: Date; scheduledFor: Date | null }): Date =>
  o.scheduledFor ? new Date(Math.max(o.createdAt.getTime(), o.scheduledFor.getTime() - LEAD_MINUTES * 60_000)) : o.createdAt;
export const waitingSinceSql = sql<Date>`greatest(${orders.createdAt}, coalesce(${orders.scheduledFor} - make_interval(mins => ${LEAD_MINUTES}), ${orders.createdAt}))`;

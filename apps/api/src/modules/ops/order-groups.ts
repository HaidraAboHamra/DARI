import type { OrderStatus } from '@dari/contracts';

export const COMPLETED = ['delivered', 'picked_up'] as const satisfies readonly OrderStatus[];
export const CANCELLED = ['cancelled', 'rejected'] as const satisfies readonly OrderStatus[];
export const ACTIVE_ORDER = ['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery'] as const satisfies readonly OrderStatus[];
export const IN_PROGRESS = ['accepted', 'preparing', 'ready', 'out_for_delivery'] as const satisfies readonly OrderStatus[];
/** Orders staff may still cancel (the merchant has not handed them over yet, or delivery is under way). */
export const CANCELLABLE: readonly OrderStatus[] = ACTIVE_ORDER;

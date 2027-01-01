import { describe, expect, it } from 'vitest';
import { canTransition, nextOrderStatuses, shopMayChooseBearer, shopNextStatuses, TERMINAL_ORDER_STATUSES } from '../src/domain/order-lifecycle';

describe('order lifecycle', () => {
  it('lets only the merchant accept a pending order', () => {
    expect(canTransition('pending', 'accepted', 'merchant', 'delivery')).toBe(true);
    expect(canTransition('pending', 'accepted', 'customer', 'delivery')).toBe(false);
  });

  it('lets the customer cancel only while pending', () => {
    expect(canTransition('pending', 'cancelled', 'customer', 'pickup')).toBe(true);
    expect(canTransition('accepted', 'cancelled', 'customer', 'pickup')).toBe(false);
  });

  it('respects fulfillment-specific transitions', () => {
    expect(nextOrderStatuses('ready', 'merchant', 'pickup')).toEqual(['picked_up', 'cancelled']);
    expect(nextOrderStatuses('ready', 'merchant', 'delivery')).toEqual(['out_for_delivery', 'cancelled']);
  });

  it('has no exits from terminal states', () => {
    for (const s of TERMINAL_ORDER_STATUSES) {
      expect(nextOrderStatuses(s, 'system', 'delivery')).toEqual([]);
    }
    expect([...TERMINAL_ORDER_STATUSES].sort()).toEqual(['cancelled', 'delivered', 'picked_up', 'rejected']);
  });

  it('offers the shop only what it may do once a Dari courier said yes', () => {
    const order = (status: 'ready' | 'out_for_delivery', delivery: Parameters<typeof shopNextStatuses>[0]['delivery']) => shopNextStatuses({ status, fulfillment: 'delivery', delivery });
    const dari = { status: 'assigned', provider: 'dari', courierId: 'c1' }, own = { ...dari, provider: 'shop' }, waiting = { status: 'requested', provider: 'dari', courierId: null };
    expect(order('ready', dari)).toEqual(['out_for_delivery', 'cancelled']);
    expect(order('out_for_delivery', { ...dari, status: 'picked_up' })).toEqual([]);
    expect(order('out_for_delivery', { ...own, status: 'picked_up' })).toEqual(['delivered']);
    expect(order('out_for_delivery', null)).toEqual(['delivered']);
    expect([waiting, own, dari, { ...own, status: 'picked_up' }].map(shopMayChooseBearer)).toEqual([true, true, false, false]);
  });
});

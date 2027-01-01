import { describe, expect, it } from 'vitest';
import {
  cashExposure,
  courierCommission,
  DEFAULT_DELIVERY_SETTINGS,
  dariFunded,
  deliveryEta,
  deliveryTerms,
  dispatchRadius,
  errandSplit,
  needsDeliveryCode,
  nextOpening,
  type OrderFigures,
  orderSplit,
  payAtPickup,
  roadKm,
  shopGoods,
  shopNet,
  travelMinutes,
} from '../src';

const shop = { lat: 35.0113, lng: 37.0532 };
const door = { lat: 35.0205, lng: 37.0521 };
const sum = (o: object) => Object.values(o).reduce((a: number, b: number) => a + b, 0);

describe('who ends up with which lira', () => {
  const base: OrderFigures = { payment: 'cash', subtotal: 40_000, discount: 0, platformDiscount: 0, deliveryFee: 5_000, deliveryCost: 5_000, deliveryShopShare: 0, total: 45_000, commission: 2_000 };
  const cases: Record<string, OrderFigures> = {
    plain: base,
    'shop coupon': { ...base, discount: 4_000, total: 41_000 },
    'city coupon paid by Dari': { ...base, discount: 6_000, platformDiscount: 6_000, total: 39_000 },
    'free delivery from the shop': { ...base, deliveryFee: 0, deliveryShopShare: 5_000, total: 40_000 },
    'free delivery from Dari': { ...base, deliveryFee: 0, total: 40_000 },
  };
  const trip = courierCommission(5_000, 1000);

  for (const [name, cash] of Object.entries(cases)) {
    it(`balances and pays everyone their due: ${name}`, () => {
      const goods = shopGoods(cash);
      for (const payment of ['cash', 'wallet'] as const) {
        const o = { ...cash, payment };
        const inHand = payment === 'cash' ? o.total : 0;
        for (const cashMode of ['pay_on_pickup', 'carry_cash'] as const) {
          const s = orderSplit(o, { provider: 'dari', cashMode, commission: trip });
          expect(sum(s)).toBe(0);
          const counter = payAtPickup({ payment, isOrder: true, goods }, cashMode);
          // Money in hand plus the books: what each side really ends up with.
          expect(s.shop + counter).toBe(shopNet(o, 'dari'));
          expect(s.courier + inHand - counter).toBe(o.deliveryCost - trip);
          expect(s.revenue + s.marketing).toBe(o.commission + trip - dariFunded(o));
          // What he may come to owe is known before he takes it.
          expect(cashExposure({ payment, isOrder: true, collect: inHand, fee: o.deliveryCost, commission: trip }, cashMode)).toBeGreaterThanOrEqual(-s.courier);
        }
        const own = orderSplit(o, { provider: 'shop' });
        expect(sum(own)).toBe(0);
        expect(own.courier).toBe(0);
        expect(own.shop + inHand).toBe(shopNet(o, 'shop'));
      }
    });
  }

  it('settles errands: in cash the courier owes only Dari’s share; from the wallet the change goes back', () => {
    expect(errandSplit({ payment: 'cash', fee: 6_000, commission: 600, budget: 30_000, spent: 28_000 })).toEqual({ escrow: 0, requester: 0, courier: -600, revenue: 600 });
    const paid = errandSplit({ payment: 'wallet', fee: 6_000, commission: 600, budget: 30_000, spent: 28_000 });
    expect(paid).toEqual({ escrow: -36_000, requester: 2_000, courier: 33_400, revenue: 600 });
    expect(sum(paid)).toBe(0);
    expect(sum(errandSplit({ payment: 'wallet', fee: 6_000, commission: 600, budget: null, spent: null }))).toBe(0);
  });
});

describe('delivery prices', () => {
  const pricing = { baseFee: 5000, perKm: 1500, minFee: 5000, maxKm: 8, roundTo: 500 };
  const business = { ownDeliveryFee: null, location: shop, freeDeliveryOver: null };

  it('costs the distance, or the shop’s own fee when that is higher', () => {
    expect(deliveryTerms(business, pricing, door, 10_000)).toMatchObject({ fee: 5_500, cost: 5_500, shopShare: 0, deliverable: true });
    // A cheaper fee is the shop's gift: it pays the difference.
    expect(deliveryTerms({ ...business, ownDeliveryFee: 2_000 }, pricing, door, 10_000)).toMatchObject({ fee: 2_000, cost: 5_500, shopShare: 3_500 });
    expect(deliveryTerms({ ...business, ownDeliveryFee: 9_000 }, pricing, door, 10_000)).toMatchObject({ fee: 9_000, cost: 9_000, shopShare: 0 });
  });

  it('is free above the shop’s threshold, at the shop’s expense', () => {
    const t = { ...business, freeDeliveryOver: 30_000 };
    expect(deliveryTerms(t, pricing, door, 29_999).fee).toBe(5_500);
    expect(deliveryTerms(t, pricing, door, 30_000)).toMatchObject({ fee: 0, cost: 5_500, shopShare: 5_500 });
  });
});

describe('dispatch', () => {
  it('widens the circle step by step', () => {
    const s = DEFAULT_DELIVERY_SETTINGS;
    expect([0, 29, 30, 60, 90, 9_999].map((age) => dispatchRadius(age, s))).toEqual([2, 2, 4, 8, 15, 15]);
  });

  it('asks for the code when the goods are already paid, or private', () => {
    expect(needsDeliveryCode({ type: 'merchant_to_citizen', payment: 'cash' })).toBe(false);
    expect(needsDeliveryCode({ type: 'merchant_to_citizen', payment: 'wallet' })).toBe(true);
    expect(needsDeliveryCode({ type: 'document', payment: 'cash' })).toBe(true);
    expect(needsDeliveryCode({ type: 'buy_for_me', payment: 'cash' })).toBe(false);
  });

  it('tells how long it will take, from what is known', () => {
    const now = new Date('2027-01-01T12:00:00Z');
    const at = (min: number) => new Date(now.getTime() + min * 60_000);
    const trip = travelMinutes(roadKm(shop, door), 'moto');
    const t = { pickup: shop, dropoff: door, arrivedAt: null, now };
    // Still cooking: the kitchen decides. Ready: the courier does.
    expect(deliveryEta({ ...t, status: 'assigned', readyAt: at(25), courier: { location: shop, vehicle: 'moto' } })).toBe(25 + 3 + trip);
    expect(deliveryEta({ ...t, status: 'assigned', readyAt: at(-5), courier: { location: shop, vehicle: 'moto' } })).toBe(1 + 3 + trip);
    expect(deliveryEta({ ...t, status: 'picked_up', readyAt: null, courier: { location: shop, vehicle: 'moto' } })).toBe(trip);
    expect(deliveryEta({ ...t, status: 'picked_up', readyAt: null, courier: { location: door, vehicle: 'moto' }, arrivedAt: now })).toBe(0);
    expect(deliveryEta({ ...t, status: 'delivered', readyAt: null, courier: null })).toBeNull();
  });
});

describe('the next opening', () => {
  const tz = 'Asia/Damascus'; // UTC+3
  const friday = new Date('2027-01-01T09:30:20Z'); // 12:30 in Salamiyah

  it('finds the first slot after now, today or later in the week', () => {
    expect(nextOpening([{ day: 5, open: '16:00', close: '23:00' }, { day: 6, open: '10:00', close: '23:00' }], friday, tz)?.toISOString()).toBe('2027-01-01T13:00:00.000Z');
    expect(nextOpening([{ day: 5, open: '08:00', close: '11:00' }, { day: 0, open: '08:00', close: '11:00' }], friday, tz)?.toISOString()).toBe('2027-01-03T05:00:00.000Z');
    expect(nextOpening([{ day: 5, open: '08:00', close: '11:00' }], friday, tz)?.toISOString()).toBe('2027-01-08T05:00:00.000Z');
    expect(nextOpening([], friday, tz)).toBeNull();
  });
});

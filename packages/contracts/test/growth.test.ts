import { describe, expect, it } from 'vitest';
import { couponDiscount, createCouponSchema, DEFAULT_LOYALTY_SETTINGS, type DeliveryTerms, isOpenOn, type LoyaltySettings, pointsFor, priceOrder, quoteErrandTrip, SCHEDULE, scheduleDays, UNKNOWN_TRIP_KM } from '../src';
import { couponText, dayAndClock, dayName } from '../src/i18n';

const terms = (fee: number, was = fee): DeliveryTerms => ({ fee, was, cost: was, shopShare: was - fee, distanceKm: 2, deliverable: true });
const plus: LoyaltySettings['plus'] = { enabled: true, price: 50_000, days: 30, freeFrom: 10_000, maxPerOrder: 4_000, pointsTimes: 2 };
const code = (o: Partial<Parameters<typeof priceOrder>[0]['coupon'] & object>) => ({ kind: 'percent' as const, discount: 0, maxDiscount: null, byDari: true, ...o });

describe('priceOrder', () => {
  it('adds the delivery to the goods', () => {
    expect(priceOrder({ subtotal: 20_000, delivery: terms(5_000), coupon: null, plus: null })).toMatchObject({ total: 25_000, deliveryFee: 5_000, deliveryCost: 5_000, deliveryOffer: null });
    expect(priceOrder({ subtotal: 20_000, delivery: null, coupon: null, plus })).toMatchObject({ total: 20_000, deliveryFee: 0, deliveryCost: 0, deliveryOffer: null });
  });

  it('says who pays a discount on the goods', () => {
    const base = { subtotal: 20_000, delivery: terms(5_000), plus: null };
    expect(priceOrder({ ...base, coupon: code({ discount: 2_000 }) })).toMatchObject({ discount: 2_000, platformDiscount: 2_000, total: 23_000 });
    expect(priceOrder({ ...base, coupon: code({ discount: 2_000, byDari: false }) })).toMatchObject({ discount: 2_000, platformDiscount: 0, total: 23_000 });
  });

  it("applies the shop's gift first, then «داري بلس», then the code", () => {
    const free = code({ kind: 'free_delivery' });
    expect(priceOrder({ subtotal: 20_000, delivery: terms(0, 5_000), coupon: null, plus })).toMatchObject({ deliveryFee: 0, deliveryWas: 5_000, deliveryShopShare: 5_000, deliveryOffer: 'shop' });
    // Dari pays at most 4,000 of this one; the customer pays the rest, the courier is paid in full.
    expect(priceOrder({ subtotal: 20_000, delivery: terms(5_000), coupon: null, plus })).toMatchObject({ deliveryFee: 1_000, deliveryCost: 5_000, deliveryShopShare: 0, deliveryOffer: 'plus', total: 21_000 });
    expect(priceOrder({ subtotal: 9_999, delivery: terms(5_000), coupon: null, plus })).toMatchObject({ deliveryFee: 5_000, deliveryOffer: null });
    expect(priceOrder({ subtotal: 20_000, delivery: terms(5_000), coupon: free, plus: null })).toMatchObject({ deliveryFee: 0, deliveryShopShare: 0, deliveryOffer: 'code' });
    expect(priceOrder({ subtotal: 20_000, delivery: terms(5_000), coupon: { ...free, byDari: false, maxDiscount: 3_000 }, plus: null })).toMatchObject({ deliveryFee: 2_000, deliveryShopShare: 3_000, deliveryOffer: 'code' });
  });
});

describe('codes', () => {
  const c = { kind: 'percent' as const, value: 10, minOrder: 10_000, maxDiscount: 1_500 };
  it('take nothing below their minimum and never more than their cap', () => {
    expect(couponDiscount(c, 9_000)).toBe(0);
    expect(couponDiscount(c, 12_000)).toBe(1_200);
    expect(couponDiscount(c, 50_000)).toBe(1_500);
    expect(couponDiscount({ ...c, kind: 'free_delivery', value: 0 }, 50_000)).toBe(0);
  });

  it('need a value, except free delivery', () => {
    const base = { code: 'hala10', title: 'أهلاً' };
    expect(createCouponSchema.parse({ ...base, kind: 'free_delivery', value: 0 })).toMatchObject({ code: 'HALA10', perUser: null, firstOrder: false });
    expect(createCouponSchema.safeParse({ ...base, kind: 'percent', value: 0 }).success).toBe(false);
    expect(createCouponSchema.safeParse({ ...base, kind: 'percent', value: 95 }).success).toBe(false);
    expect(couponText({ kind: 'free_delivery', value: 0 })).toBe('توصيل مجاني');
  });
});

describe('points', () => {
  const on: LoyaltySettings = { ...DEFAULT_LOYALTY_SETTINGS, points: { enabled: true, earnEvery: 1_000, value: 10, minRedeem: 100 } };
  it('count whole steps, more for subscribers, and nothing while off', () => {
    expect(pointsFor(12_999, on, false)).toBe(12);
    expect(pointsFor(12_999, on, true)).toBe(24);
    expect(pointsFor(-5, on, false)).toBe(0);
    expect(pointsFor(12_999, DEFAULT_LOYALTY_SETTINGS, true)).toBe(0);
  });
});

describe('quoteErrandTrip', () => {
  const pricing = { baseFee: 3_000, perKm: 1_000, minFee: 3_000, maxKm: 5, roundTo: 100 };
  const a = { lat: 35.01, lng: 37.05 };
  it('prices an errand without pins as a usual trip, and refuses a far one', () => {
    const usual = quoteErrandTrip(pricing);
    expect(usual).toMatchObject({ distanceKm: null, deliverable: true });
    expect(quoteErrandTrip(pricing, a)).toEqual(usual);
    const near = quoteErrandTrip(pricing, a, { lat: 35.011, lng: 37.051 });
    expect(near.distanceKm).toBeLessThan(UNKNOWN_TRIP_KM);
    expect(near.fee).toBeLessThan(usual.fee);
    expect(quoteErrandTrip(pricing, a, { lat: 35.2, lng: 37.05 }).deliverable).toBe(false);
  });
});

describe('scheduleDays', () => {
  const TZ = 'Asia/Damascus';
  const now = new Date('2027-01-01T12:10:00Z'); // Friday 15:10 in Damascus
  it('offers half hours after the notice, for a week', () => {
    const days = scheduleDays(now, TZ);
    expect(days[0]).toMatchObject({ date: '2027-01-01' });
    expect(days[0]!.slots[0]).toBe('2027-01-01T13:00:00.000Z');
    expect(days).toHaveLength(SCHEDULE.maxDaysAhead + 1);
    expect(new Date(days.at(-1)!.slots.at(-1)!).getTime()).toBeLessThanOrEqual(now.getTime() + SCHEDULE.maxDaysAhead * 86_400_000);
  });

  it('keeps to the hours of the shop, past midnight too', () => {
    const hours = [{ day: 5, open: '18:00', close: '01:00' }, { day: 6, open: '10:00', close: '11:00' }];
    const days = scheduleDays(now, TZ, hours);
    expect(days[0]!.slots[0]).toBe('2027-01-01T15:00:00.000Z');
    expect(days[1]!.slots.slice(0, 3)).toEqual(['2027-01-01T21:00:00.000Z', '2027-01-01T21:30:00.000Z', '2027-01-02T07:00:00.000Z']);
    expect(days.every((d) => [5, 6].includes(new Date(`${d.date}T12:00:00Z`).getUTCDay()))).toBe(true);
    expect(isOpenOn(hours, 6, 30)).toBe(true);
    expect(isOpenOn(hours, 6, 90)).toBe(false);
  });

  it('names days the way people do', () => {
    expect(dayName('2027-01-01T15:00:00Z', now.getTime())).toBe('اليوم');
    expect(dayAndClock('2027-01-02T07:00:00Z', now.getTime())).toMatch(/^غداً /);
  });
});

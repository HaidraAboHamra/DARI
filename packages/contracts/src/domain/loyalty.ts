/**
 * Points and «داري بلس» (docs/DELIVERY.md). Dari pays for both, so they stay off until the
 * owner sets the numbers; the ones here only fill the form the first time.
 */
export interface LoyaltySettings {
  points: {
    enabled: boolean;
    /** One point for each this much spent, in stored units. */
    earnEvery: number;
    /** What one point is worth once changed to balance, in stored units. */
    value: number;
    /** The fewest points that can be changed at once. */
    minRedeem: number;
  };
  plus: {
    enabled: boolean;
    price: number;
    days: number;
    /** Free delivery on orders from this amount. */
    freeFrom: number;
    /** The most Dari pays for one delivery; the customer pays what is above it. */
    maxPerOrder: number;
    /** A subscriber's points count this many times. */
    pointsTimes: number;
  };
}

export const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  points: { enabled: false, earnEvery: 1_000, value: 10, minRedeem: 100 },
  plus: { enabled: false, price: 50_000, days: 30, freeFrom: 10_000, maxPerOrder: 10_000, pointsTimes: 2 },
};

/** What a completed purchase earns. */
export const pointsFor = (amount: number, s: LoyaltySettings, plus: boolean): number =>
  s.points.enabled ? Math.floor(Math.max(0, amount) / s.points.earnEvery) * (plus ? s.plus.pointsTimes : 1) : 0;

export const pointsValue = (points: number, s: LoyaltySettings): number => points * s.points.value;

/** Where points came from, and where they went. */
export const POINT_KINDS = ['order', 'errand', 'ride', 'redeem'] as const;
export type PointKind = (typeof POINT_KINDS)[number];
export const POINT_KIND_LABEL: Record<PointKind, string> = { order: 'طلب', errand: 'توصيلة', ride: 'مشوار', redeem: 'تحويل إلى رصيد' };

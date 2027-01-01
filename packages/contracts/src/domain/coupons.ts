import type { CouponKind } from '../enums';

export interface CouponRule {
  kind: CouponKind;
  value: number;
  minOrder: number;
  /** The most it may take off (percent and free-delivery codes), in stored units. */
  maxDiscount: number | null;
}

/** What a code takes off the goods. Never negative, never above the subtotal; a free-delivery code leaves them alone. */
export function couponDiscount(rule: CouponRule, subtotal: number): number {
  if (subtotal < rule.minOrder || rule.kind === 'free_delivery') return 0;
  const raw = rule.kind === 'percent' ? Math.floor((subtotal * Math.min(rule.value, 100)) / 100) : rule.value;
  const capped = rule.maxDiscount !== null ? Math.min(raw, rule.maxDiscount) : raw;
  return Math.max(0, Math.min(capped, subtotal));
}

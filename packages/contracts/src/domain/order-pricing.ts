import type { CouponKind } from '../enums';
import type { DeliveryTerms } from './delivery-pricing';
import type { LoyaltySettings } from './loyalty';

/** Why a delivery costs the customer less than its price. */
export const DELIVERY_OFFERS = ['shop', 'code', 'plus'] as const;
export type DeliveryOffer = (typeof DELIVERY_OFFERS)[number];
export const DELIVERY_OFFER_LABEL: Record<DeliveryOffer, string> = { shop: 'هدية من المحل', code: 'بالكود', plus: 'داري بلس' };

export interface OrderPrice {
  subtotal: number;
  /** Off the goods, and the part of it Dari pays. */
  discount: number;
  platformDiscount: number;
  /** What the customer pays for delivery, and what it was before any offer. */
  deliveryFee: number;
  deliveryWas: number;
  /** What the courier is paid for it, and the part the shop offers. Dari pays what is left. */
  deliveryCost: number;
  deliveryShopShare: number;
  deliveryOffer: DeliveryOffer | null;
  total: number;
}

/**
 * An order's price with every offer on it. One delivery offer applies, the first that covers it:
 * the shop's own, then «داري بلس», then a free-delivery code (paid by whoever made the code).
 */
export function priceOrder(o: {
  subtotal: number;
  delivery: DeliveryTerms | null;
  coupon: { kind: CouponKind; discount: number; maxDiscount: number | null; byDari: boolean } | null;
  plus: LoyaltySettings['plus'] | null;
}): OrderPrice {
  const was = o.delivery?.was ?? 0;
  let fee = o.delivery?.fee ?? 0;
  let shopShare = o.delivery?.shopShare ?? 0;
  let offer: DeliveryOffer | null = fee < was ? 'shop' : null;
  if (fee > 0 && o.plus && o.subtotal >= o.plus.freeFrom) {
    fee -= Math.min(fee, o.plus.maxPerOrder);
    offer = 'plus';
  } else if (fee > 0 && o.coupon?.kind === 'free_delivery') {
    const covered = Math.min(fee, o.coupon.maxDiscount ?? fee);
    fee -= covered;
    if (!o.coupon.byDari) shopShare += covered;
    offer = 'code';
  }
  const discount = o.coupon?.discount ?? 0;
  return {
    subtotal: o.subtotal,
    discount,
    platformDiscount: o.coupon?.byDari ? discount : 0,
    deliveryFee: fee,
    deliveryWas: was,
    deliveryCost: o.delivery?.cost ?? 0,
    deliveryShopShare: shopShare,
    deliveryOffer: offer,
    total: o.subtotal - discount + fee,
  };
}

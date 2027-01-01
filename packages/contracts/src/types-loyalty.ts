import type { LoyaltySettings, PointKind } from './domain/loyalty';
import type { DeliveryOffer } from './domain/order-pricing';
import type { OpeningHours } from './schemas/business';
import type { Place } from './schemas/common';
import type { BusinessSummary, Product } from './types';
import type { Coupon } from './types-v2';

export interface SavedAddress {
  id: string;
  label: string;
  place: Place;
  isDefault: boolean;
}

/** A customer's points and subscription on one page. */
export interface LoyaltyOverview {
  settings: LoyaltySettings;
  points: number;
  /** What the points are worth now, as balance. */
  value: number;
  plus: {
    /** Null when not subscribed (or it ended). */
    until: string | null;
    autoRenew: boolean;
    /** Delivery paid by Dari since the subscription began. */
    saved: number;
  };
  walletBalance: number;
  history: { id: string; kind: PointKind; points: number; memo: string | null; createdAt: string }[];
}

export interface AdminLoyaltyStats {
  subscribers: number;
  renewing: number;
  /** Last 30 days: subscriptions sold, and what Dari paid for their deliveries. */
  plusIncome: number;
  plusDeliveries: number;
  plusCost: number;
  /** Points people hold, and what was changed to balance in the last 30 days. */
  pointsHeld: number;
  redeemed: number;
}

export interface OrderQuote {
  subtotal: number;
  discount: number;
  deliveryFee: number;
  /** The delivery before any offer. */
  deliveryWas: number;
  deliveryOffer: DeliveryOffer | null;
  total: number;
  distanceKm: number | null;
  coupon: { code: string; title: string } | null;
  /** Why the typed code does not work. */
  couponError: string | null;
  /** This much more and the delivery is free. */
  addForFree: number | null;
  /** What «داري بلس» would take off this delivery, for whoever has not got it. */
  plusWouldSave: number;
  /** Codes open to everyone that work on this cart. */
  codes: Pick<Coupon, 'code' | 'title' | 'kind' | 'value'>[];
  isOpen: boolean;
  /** When a closed shop opens next, and its hours for ordering ahead. */
  opensAt: string | null;
  openingHours: OpeningHours;
  etaMinutes: number;
  /** Points this order earns once it arrives. */
  points: number;
  walletBalance: number | null;
  /** The first thing that stops the order. */
  problem: { code: string; message: string } | null;
}

/** An item sold below its usual price, with its shop. */
export interface Deal {
  product: Product;
  business: BusinessSummary;
}

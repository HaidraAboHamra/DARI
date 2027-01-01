import type { GeoPoint } from '../schemas/common';

/** City delivery pricing, set by admins (fees in the city currency). */
export interface DeliveryPricing {
  /** Fee for the first kilometre (pickup + handover). */
  baseFee: number;
  /** Added per kilometre beyond the first. */
  perKm: number;
  /** Never charge less than this. */
  minFee: number;
  /** Orders farther than this (road km) are not delivered. */
  maxKm: number;
  /** Fees are rounded up to this step (e.g. 500 SYP). */
  roundTo: number;
}

export interface DeliveryQuote {
  /** Estimated road distance in km (straight line × ROAD_FACTOR), one decimal. */
  distanceKm: number;
  fee: number;
  deliverable: boolean;
  maxKm: number;
}

/** Streets are rarely straight: road distance ≈ 1.3 × straight-line distance in a small city grid. */
export const ROAD_FACTOR = 1.3;

/** Defaults for a city that has only a flat base fee configured. */
export function defaultPricing(baseFee: number): DeliveryPricing {
  return { baseFee, perKm: 1500, minFee: baseFee, maxKm: 15, roundTo: 500 };
}

/** Great-circle distance in km (haversine). */
export function straightKm(a: GeoPoint, b: GeoPoint): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Without a pin on one side a trip is priced and timed as this long. */
export const UNKNOWN_TRIP_KM = 3;

function feeFor(pricing: DeliveryPricing, km: number): number {
  const raw = pricing.baseFee + Math.max(0, km - 1) * pricing.perKm;
  const step = Math.max(1, pricing.roundTo);
  return Math.max(pricing.minFee, Math.ceil(raw / step) * step);
}

/** Prices a delivery between two points. Shared by the API (authoritative) and the apps (preview). */
export function quoteDelivery(pricing: DeliveryPricing, from: GeoPoint, to: GeoPoint): DeliveryQuote {
  const km = Math.round(straightKm(from, to) * ROAD_FACTOR * 10) / 10;
  return { distanceKm: km, fee: feeFor(pricing, km), deliverable: km <= pricing.maxKm, maxKm: pricing.maxKm };
}

/** An errand between places that may only be described in words: leaving a pin out never makes it cheaper than it is. */
export function quoteErrandTrip(pricing: DeliveryPricing, from?: GeoPoint | null, to?: GeoPoint | null): { fee: number; distanceKm: number | null; deliverable: boolean } {
  return from && to ? quoteDelivery(pricing, from, to) : { fee: feeFor(pricing, UNKNOWN_TRIP_KM), distanceKm: null, deliverable: true };
}

/**
 * A business's delivery offer to a customer: its own flat fee if the merchant set one,
 * otherwise distance pricing when both locations are known, otherwise the base fee.
 */
export function businessQuote(
  business: { ownDeliveryFee: number | null; location: GeoPoint | null },
  pricing: DeliveryPricing,
  customer?: GeoPoint | null,
): { fee: number; distanceKm: number | null; deliverable: boolean } {
  const distance = business.location && customer ? quoteDelivery(pricing, business.location, customer) : null;
  return {
    fee: business.ownDeliveryFee ?? distance?.fee ?? pricing.baseFee,
    distanceKm: distance?.distanceKm ?? null,
    deliverable: distance?.deliverable ?? true,
  };
}

export interface DeliveryTerms {
  /** What the customer pays. */
  fee: number;
  /** The same before the shop's free-delivery offer. */
  was: number;
  /** What a Dari courier earns for it (before Dari's share). */
  cost: number;
  /** The part of the cost the shop offers its customers. */
  shopShare: number;
  distanceKm: number | null;
  deliverable: boolean;
}

/**
 * The full price of bringing an order: the customer pays what the shop's page shows (or nothing
 * from the shop's free-delivery amount up), a courier is never paid less than the city's price,
 * and the shop covers the difference it chose to offer.
 */
export function deliveryTerms(
  business: { ownDeliveryFee: number | null; location: GeoPoint | null; freeDeliveryOver: number | null },
  pricing: DeliveryPricing,
  customer: GeoPoint | null | undefined,
  goods: number,
): DeliveryTerms {
  const quote = businessQuote(business, pricing, customer);
  const city = businessQuote({ ...business, ownDeliveryFee: null }, pricing, customer).fee;
  const fee = business.freeDeliveryOver !== null && goods >= business.freeDeliveryOver ? 0 : quote.fee;
  const cost = Math.max(city, quote.fee);
  return { fee, was: quote.fee, cost, shopShare: cost - fee, distanceKm: quote.distanceKm, deliverable: quote.deliverable };
}

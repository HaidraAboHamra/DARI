import type { PlanId, Vertical } from '../enums';
import { MERCHANT_SERVICE_INFO, MERCHANT_SERVICES, type MerchantAudience, type MerchantService } from './merchant-services';
import { PLANS } from './plans';

/**
 * The sellable catalogue: every plan, every service and every bundle, priced by Dari's staff
 * (no price lives in code — the constants in plans.ts / merchant-services.ts are only the first
 * defaults). Stored as the `billing-catalog` setting, so every change is audited with the value
 * before it: that audit trail is the price history.
 */

export const BILLING_CYCLES = ['monthly', 'quarterly', 'annual'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const BILLING_CYCLE_MONTHS: Record<BillingCycle, number> = { monthly: 1, quarterly: 3, annual: 12 };
export const BILLING_CYCLE_LABEL: Record<BillingCycle, string> = { monthly: 'شهري', quarterly: 'كل 3 أشهر', annual: 'سنوي' };

export type PaidPlanId = Exclude<PlanId, 'free'>;
export const PAID_PLAN_IDS = ['starter', 'business', 'pro'] as const satisfies readonly PaidPlanId[];

/** Price card of one product (a plan, a service or a bundle). */
export interface ProductPrice {
  /** Monthly list price in SYP. */
  monthlyPrice: number;
  /** Discount in percent when paying for 3 months at once. */
  quarterlyDiscount: number;
  /** Discount in percent when paying for 12 months at once. */
  annualDiscount: number;
  /** Free days a merchant can start once on their own; 0 = no self-serve trial. */
  trialDays: number;
  /** Off = not sold to new buyers; existing subscriptions keep running until they end. */
  active: boolean;
}

export const BUNDLE_ID_PATTERN = /^[a-z][a-z0-9-]{1,39}$/;

export interface BundleDef extends ProductPrice {
  /** Stable slug, e.g. `restaurant-pack`. */
  id: string;
  nameAr: string;
  description: string;
  services: MerchantService[];
  /** Shown to these audiences first in the marketplace (empty = everyone). */
  audiences: MerchantAudience[];
}

export interface BillingCatalog {
  plans: Record<PaidPlanId, ProductPrice>;
  services: Record<MerchantService, ProductPrice>;
  bundles: BundleDef[];
}

const card = (monthlyPrice: number, trialDays = 0): ProductPrice => ({ monthlyPrice, quarterlyDiscount: 5, annualDiscount: 15, trialDays, active: true });

/** Starting catalogue, used until staff save their own. */
export const DEFAULT_BILLING_CATALOG: BillingCatalog = {
  plans: { starter: card(PLANS.starter.monthlyPrice), business: card(PLANS.business.monthlyPrice), pro: card(PLANS.pro.monthlyPrice) },
  services: Object.fromEntries(
    MERCHANT_SERVICES.map((s) => [s, card(MERCHANT_SERVICE_INFO[s].addonMonthlyPrice, s === 'featured' ? 0 : 7)]),
  ) as Record<MerchantService, ProductPrice>,
  bundles: [
    {
      id: 'restaurant-pack',
      nameAr: 'حزمة المطعم',
      description: 'الصالة والمطبخ ونقطة البيع والمخزون معاً.',
      services: ['dine_in', 'pos', 'inventory'],
      audiences: ['food'],
      ...card(160_000),
    },
    {
      id: 'shop-pack',
      nameAr: 'حزمة المتجر',
      description: 'كاشير يعمل دون إنترنت، مخزون ومشتريات، ودفتر ديون.',
      services: ['pos', 'inventory', 'ledger'],
      audiences: ['shops'],
      ...card(135_000),
    },
    {
      id: 'growth-pack',
      nameAr: 'حزمة النمو',
      description: 'كوبونات، قاعدة زبائن، رسائل لمتابعيك وتحليلات ذكية.',
      services: ['coupons', 'crm', 'broadcasts', 'smart_insights'],
      audiences: [],
      ...card(115_000),
    },
  ],
};

/** Price for one purchase of `months` (a cycle gets its discount; other lengths pay list price). */
export function priceFor(p: Pick<ProductPrice, 'monthlyPrice' | 'quarterlyDiscount' | 'annualDiscount'>, months: number): number {
  const discount = months === 12 ? p.annualDiscount : months === 3 ? p.quarterlyDiscount : 0;
  return Math.round((p.monthlyPrice * months * (100 - discount)) / 100);
}

/** Which marketplace audience a business vertical belongs to. */
export const VERTICAL_AUDIENCE: Record<Vertical, MerchantAudience> = {
  food: 'food',
  shopping: 'shops',
  services: 'providers',
  health: 'providers',
  appointments: 'providers',
  jobs: 'providers',
  news: 'providers',
  events: 'events',
  trips: 'events',
  stays: 'property',
  property: 'property',
};

/**
 * Entitlement of one service for one business, from strongest to weakest source:
 * Dari's off switch (suspended) › Dari's grant › plan › bundle › add-on › trial.
 */
export const ENTITLEMENT_STATES = ['included', 'bundle', 'active', 'trial', 'granted', 'suspended', 'pending_payment', 'expired', 'available'] as const;
export type EntitlementState = (typeof ENTITLEMENT_STATES)[number];

export const ENTITLEMENT_STATE_LABEL: Record<EntitlementState, string> = {
  included: 'ضمن الباقة',
  bundle: 'ضمن حزمة',
  active: 'مفعّلة',
  trial: 'تجربة مجانية',
  granted: 'ممنوحة من داري',
  suspended: 'موقوفة',
  pending_payment: 'بانتظار الدفع',
  expired: 'منتهية',
  available: 'متاحة للشراء',
};

/** States in which the service works. */
export const ENTITLED_STATES: readonly EntitlementState[] = ['included', 'bundle', 'active', 'trial', 'granted'];

/** «باقة أعمال» / «نقطة البيع» / «حزمة المطعم» — the bundle name comes from the catalogue when given. */
export function billingItemLabel(item: { plan?: PlanId | null; service?: MerchantService | null; bundleId?: string | null }, bundles: readonly Pick<BundleDef, 'id' | 'nameAr'>[] = []): string {
  if (item.plan) return `باقة ${PLANS[item.plan].nameAr}`;
  if (item.service) return MERCHANT_SERVICE_INFO[item.service].nameAr;
  return bundles.find((b) => b.id === item.bundleId)?.nameAr ?? `حزمة ${item.bundleId ?? ''}`;
}

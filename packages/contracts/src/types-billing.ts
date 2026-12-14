import type { BillingCatalog, BundleDef, EntitlementState } from './domain/billing-catalog';
import type { MerchantService } from './domain/merchant-services';
import type { PaymentMethod, PlanId, SubscriptionRequestStatus } from './enums';
import type { Subscription } from './types-v2';

export interface MerchantServiceStatus {
  service: MerchantService;
  /** Where the business gets it from right now, or null when it is not active. */
  source: 'plan' | 'addon' | 'admin' | 'bundle' | 'trial' | null;
  addonExpiresAt: string | null;
  /** The full entitlement state (see ENTITLEMENT_STATES). */
  state: EntitlementState;
  /** When the current entitlement ends (add-on, bundle, trial or a temporary grant); null = open-ended or none. */
  expiresAt: string | null;
  /** The bundle that carries it, when state is `bundle`. */
  bundleId: string | null;
  /** A self-serve trial was already used for this service. */
  trialUsed: boolean;
  /** Dari's override for this business: true = on whatever the plan, false = off whatever the plan, null = follow the plan. */
  adminSwitch: boolean | null;
}

export interface SubscriptionRequest {
  id: string;
  business: { id: string; name: string; slug: string };
  kind: 'plan' | 'addon' | 'bundle';
  plan: PlanId | null;
  service: MerchantService | null;
  bundleId: string | null;
  months: number;
  note: string | null;
  status: SubscriptionRequestStatus;
  /** Catalog price × months, as a starting point for the amount staff record. */
  suggestedAmount: number;
  requestedBy: { name: string | null; phone: string };
  decidedBy: { name: string | null; phone: string } | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

export interface BillingPayment {
  id: string;
  plan: PlanId | null;
  service: MerchantService | null;
  bundleId: string | null;
  months: number;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  periodEnd: string;
  createdAt: string;
}

export interface BusinessBilling {
  subscription: Subscription;
  services: MerchantServiceStatus[];
  requests: SubscriptionRequest[];
  payments: BillingPayment[];
  /** Prices in force, for the marketplace. */
  catalog: BillingCatalog;
  bundles: BusinessBundle[];
  recommendations: BillingRecommendation[];
}

export interface BusinessBundle {
  bundleId: string;
  nameAr: string;
  services: MerchantService[];
  expiresAt: string;
  active: boolean;
}

/** An upsell worked out from the business's own data; `reason` says which data. */
export interface BillingRecommendation {
  kind: 'plan' | 'service' | 'bundle';
  id: string;
  title: string;
  reason: string;
  monthlyPrice: number;
  /** Monthly saving against what the business pays or would pay separately. */
  saving: number;
}

export type BillingBundle = BundleDef;

export interface BillingProductStat {
  /** `plan:pro`, `service:pos` or `bundle:shop-pack`. */
  product: string;
  label: string;
  activePaid: number;
  activeTrials: number;
  mrr: number;
  revenue90d: number;
}

/** Subscription health, computed from recorded payments only (amount 0 = trial/gift, not revenue). */
export interface BillingAnalytics {
  mrr: number;
  arr: number;
  activePaid: number;
  activeTrials: number;
  payingBusinesses: number;
  /** Paid subscriptions alive 30 days ago and not alive now, out of those alive 30 days ago (0..1). */
  churn30d: number;
  churned30d: number;
  /** Trials ended in the last 90 days that were followed by a paid period (0..1). */
  trialConversion: number;
  trialsEnded90d: number;
  revenue30d: number;
  arpa: number;
  pendingRequests: number;
  expiringIn7d: number;
  byMonth: { month: string; revenue: number }[];
  byProduct: BillingProductStat[];
}

import type { MerchantService } from './domain/merchant-services';
import type { PaymentMethod, PlanId, SubscriptionRequestStatus } from './enums';
import type { Subscription } from './types-v2';

export interface MerchantServiceStatus {
  service: MerchantService;
  /** Where the business gets it from right now, or null when it is not active. */
  source: 'plan' | 'addon' | 'admin' | null;
  addonExpiresAt: string | null;
  /** Dari's override for this business: true = on whatever the plan, false = off whatever the plan, null = follow the plan. */
  adminSwitch: boolean | null;
}

export interface SubscriptionRequest {
  id: string;
  business: { id: string; name: string; slug: string };
  kind: 'plan' | 'addon';
  plan: PlanId | null;
  service: MerchantService | null;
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
}

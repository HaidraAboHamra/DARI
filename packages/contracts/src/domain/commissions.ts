import type { Vertical } from '../enums';

/**
 * Dari's share of merchant sales (docs/SUPER_APP.md §3): a rate per vertical set by the
 * admin, with a per-business exception. Taken when an order completes: from the escrowed
 * payment for wallet orders, as a debt on the business wallet for cash orders.
 */
export const ORDER_PAYMENTS = ['cash', 'wallet'] as const;
export type OrderPayment = (typeof ORDER_PAYMENTS)[number];
export const ORDER_PAYMENT_LABEL: Record<OrderPayment, string> = { cash: 'نقداً عند الاستلام', wallet: 'محفظة داري' };

export interface CommissionSettings {
  /** Basis points (1000 = 10%) for verticals without their own rate. */
  defaultBps: number;
  byVertical: Partial<Record<Vertical, number>>;
  /** Negotiated rates, by business id. */
  byBusiness: Record<string, number>;
  /** How much unpaid commission (cash orders) a business may owe before settling. */
  businessCreditLimit: number;
}

export const DEFAULT_COMMISSION_SETTINGS: CommissionSettings = {
  defaultBps: 500,
  byVertical: { food: 1000 },
  byBusiness: {},
  businessCreditLimit: 1_000_000,
};

export function orderCommissionBps(s: CommissionSettings, vertical: Vertical, businessId: string): number {
  return s.byBusiness[businessId] ?? s.byVertical[vertical] ?? s.defaultBps;
}

/** Commission on what the merchant sold (after their own coupon), never on the delivery fee. */
export const orderCommission = (subtotal: number, discount: number, bps: number): number => Math.max(0, Math.round(((subtotal - discount) * bps) / 10000));

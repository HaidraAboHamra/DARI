/** Point of sale (docs/MERCHANT_ERP.md §5): tender methods and document kinds. */
export const POS_PAYMENT_METHODS = ['cash', 'bank', 'credit'] as const;
export type PosPaymentMethod = (typeof POS_PAYMENT_METHODS)[number];
export const POS_PAYMENT_LABEL: Readonly<Record<PosPaymentMethod, string>> = {
  cash: 'نقداً',
  bank: 'تحويل أو محفظة',
  credit: 'على الحساب (دين)',
};

export const POS_SALE_KINDS = ['sale', 'return'] as const;
export type PosSaleKind = (typeof POS_SALE_KINDS)[number];

export const POS_SHIFT_STATUSES = ['open', 'closed'] as const;
export type PosShiftStatus = (typeof POS_SHIFT_STATUSES)[number];

/** Why a synced sale was marked for the manager's review (never a reason to reject it). */
export const POS_SALE_FLAGS = ['negative_stock', 'over_credit_limit', 'late_after_close', 'price_changed', 'expired_lot'] as const;
export type PosSaleFlag = (typeof POS_SALE_FLAGS)[number];
export const POS_SALE_FLAG_LABEL: Readonly<Record<PosSaleFlag, string>> = {
  negative_stock: 'بيع بمخزون سالب',
  over_credit_limit: 'تجاوز حد الدين',
  late_after_close: 'وصل بعد إغلاق الوردية',
  price_changed: 'سعر مختلف عن سعر الصنف',
  expired_lot: 'بيع من دفعة منتهية الصلاحية',
};

/** Outcome of one sale in a sync batch. */
export const POS_SYNC_STATUSES = ['created', 'duplicate', 'failed'] as const;
export type PosSyncStatus = (typeof POS_SYNC_STATUSES)[number];

/**
 * Invoice arithmetic shared by the cashier device and the server, so both always agree.
 * Prices and discounts are stored lira units; quantities may be fractional (sold by weight).
 */
export function posTotals(lines: readonly { qty: number; unitPrice: number; discount?: number }[], invoiceDiscount = 0) {
  const subtotal = lines.reduce((s, l) => s + Math.round(l.unitPrice * l.qty), 0);
  const discount = lines.reduce((s, l) => s + (l.discount ?? 0), 0) + invoiceDiscount;
  return { subtotal, discount, total: subtotal - discount };
}

/**
 * What the customer handed over against `total`. Lira payments are stored units like `total`,
 * dollar payments are dollars, converted at `rate` (stored lira units per dollar). Change is
 * given in lira from the cash paid.
 */
export function posTender(total: number, payments: readonly { method: PosPaymentMethod; currency: 'SYP' | 'USD'; amount: number }[], rate: number | null) {
  const base = (p: { currency: 'SYP' | 'USD'; amount: number }) => (p.currency === 'USD' ? Math.round(p.amount * (rate ?? 0)) : Math.round(p.amount));
  const paid = payments.reduce((s, p) => s + base(p), 0);
  const cash = payments.filter((p) => p.method === 'cash').reduce((s, p) => s + base(p), 0);
  const change = Math.max(0, paid - total);
  return { paid, change, shortfall: Math.max(0, total - paid), changeValid: change <= cash };
}

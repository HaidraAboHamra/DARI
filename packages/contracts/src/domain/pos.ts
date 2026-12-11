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
export const POS_SALE_FLAGS = ['negative_stock', 'over_credit_limit', 'late_after_close', 'price_changed'] as const;
export type PosSaleFlag = (typeof POS_SALE_FLAGS)[number];
export const POS_SALE_FLAG_LABEL: Readonly<Record<PosSaleFlag, string>> = {
  negative_stock: 'بيع بمخزون سالب',
  over_credit_limit: 'تجاوز حد الدين',
  late_after_close: 'وصل بعد إغلاق الوردية',
  price_changed: 'سعر مختلف عن سعر الصنف',
};

/** Outcome of one sale in a sync batch. */
export const POS_SYNC_STATUSES = ['created', 'duplicate', 'failed'] as const;
export type PosSyncStatus = (typeof POS_SYNC_STATUSES)[number];

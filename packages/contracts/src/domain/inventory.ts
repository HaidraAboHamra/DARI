/** Inventory (docs/MERCHANT_ERP.md §3–4): units, stock movement kinds, dollar pricing. */
export const STOCK_UNITS = ['piece', 'kg', 'g', 'liter', 'box', 'pack', 'meter', 'dozen'] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];
export const STOCK_UNIT_LABEL: Readonly<Record<StockUnit, string>> = {
  piece: 'قطعة',
  kg: 'كغ',
  g: 'غرام',
  liter: 'لتر',
  box: 'علبة',
  pack: 'طرد',
  meter: 'متر',
  dozen: 'دزينة',
};

export const STOCK_MOVE_KINDS = [
  'opening',
  'purchase',
  'purchase_return',
  'sale',
  'sale_return',
  'adjustment',
  'count',
  'transfer_in',
  'transfer_out',
  'consumption',
  'waste',
] as const;
export type StockMoveKind = (typeof STOCK_MOVE_KINDS)[number];
export const STOCK_MOVE_LABEL: Readonly<Record<StockMoveKind, string>> = {
  opening: 'رصيد افتتاحي',
  purchase: 'شراء',
  purchase_return: 'مرتجع لمورد',
  sale: 'بيع',
  sale_return: 'مرتجع من زبون',
  adjustment: 'تسوية',
  count: 'فرق جرد',
  transfer_in: 'تحويل وارد',
  transfer_out: 'تحويل صادر',
  consumption: 'استهلاك وصفة',
  waste: 'تالف',
};

export const ADJUST_REASONS = ['waste', 'damage', 'expired', 'gift', 'correction', 'opening'] as const;
export type AdjustReason = (typeof ADJUST_REASONS)[number];
export const ADJUST_REASON_LABEL: Readonly<Record<AdjustReason, string>> = {
  waste: 'تالف',
  damage: 'كسر أو عطب',
  expired: 'منتهي الصلاحية',
  gift: 'هدية أو عينة',
  correction: 'تصحيح',
  opening: 'رصيد افتتاحي',
};

/**
 * Lira price for a dollar-priced item at a rate, rounded up to a whole new lira so
 * prices stay round on the shelf. `cents` are USD cents.
 */
export function usdToSypPrice(cents: number, rate: number): number {
  return Math.ceil(((cents / 100) * rate) / 100) * 100;
}

/** Quantities keep 3 decimals (grams of a kilo). */
export const roundQty = (q: number): number => Math.round(q * 1000) / 1000;

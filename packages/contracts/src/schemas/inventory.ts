import { z } from 'zod';
import { ERP_CURRENCIES } from '../domain/erp';
import { ADJUST_REASONS, STOCK_UNITS } from '../domain/inventory';
import { queryFlagSchema } from './common';
import { isoDateSchema } from './erp';

const qty = z.coerce.number().positive('الكمية أكبر من صفر').max(1e9);
const barcode = z.string().trim().regex(/^[0-9A-Za-z-]{4,32}$/, 'باركود غير صالح');
const displayMoney = z.coerce.number().min(0).max(1e12);

export const upsertItemSchema = z.object({
  sku: z.string().trim().max(40).optional(),
  barcodes: z.array(barcode).max(10).optional(),
  unit: z.enum(STOCK_UNITS).default('piece'),
  soldByWeight: z.boolean().optional(),
  /** Dollar price; the lira price follows the day rate. Empty = priced in lira. */
  priceUsd: z.coerce.number().positive().max(1e7).nullable().optional(),
  reorderLevel: z.coerce.number().min(0).max(1e9).nullable().optional(),
  trackBatches: z.boolean().optional(),
  /** Item code the shop's scale prints on its labels (supermarkets). Empty clears it. */
  plu: z.string().trim().regex(/^\d{1,6}$/, 'رقم الميزان أرقام فقط (حتى 6)').nullable().optional(),
  /** Active ingredient / scientific name (pharmacies): search and alternatives. */
  genericName: z.string().trim().max(120).nullable().optional(),
  /** Prescription-only: the cashier confirms the prescription. */
  rxOnly: z.boolean().optional(),
});
export type UpsertItemInput = z.infer<typeof upsertItemSchema>;

export const warehouseSchema = z.object({ name: z.string().trim().min(2).max(80) });
export type WarehouseInput = z.infer<typeof warehouseSchema>;

export const purchaseLineSchema = z.object({
  productId: z.uuid(),
  qty,
  /** Unit price in the invoice currency (display units). */
  unitPrice: displayMoney,
  lot: z.string().trim().max(40).optional(),
  expiresOn: isoDateSchema.optional(),
});

export const createPurchaseSchema = z.object({
  partyId: z.uuid(),
  warehouseId: z.uuid().optional(),
  date: isoDateSchema.optional(),
  currency: z.enum(ERP_CURRENCIES).default('SYP'),
  rate: z.coerce.number().positive().max(10_000_000).optional(),
  supplierRef: z.string().trim().max(60).optional(),
  note: z.string().trim().max(500).optional(),
  discount: displayMoney.optional(),
  /** Paid now from the till/bank (display units); the rest stays as debt to the supplier. */
  paid: displayMoney.optional(),
  cashAccountId: z.uuid().optional(),
  lines: z.array(purchaseLineSchema).min(1, 'أضف صنفاً واحداً على الأقل').max(300),
});
export type CreatePurchaseInput = z.infer<typeof createPurchaseSchema>;

export const stockCountSchema = z.object({
  warehouseId: z.uuid().optional(),
  date: isoDateSchema.optional(),
  note: z.string().trim().max(300).optional(),
  lines: z.array(z.object({ productId: z.uuid(), counted: z.coerce.number().min(0).max(1e9) })).min(1).max(1000),
});
export type StockCountInput = z.infer<typeof stockCountSchema>;

export const stockAdjustSchema = z.object({
  warehouseId: z.uuid().optional(),
  date: isoDateSchema.optional(),
  reason: z.enum(ADJUST_REASONS),
  note: z.string().trim().max(300).optional(),
  lines: z
    .array(
      z.object({
        productId: z.uuid(),
        /** + adds stock, − removes it. */
        qty: z.coerce.number().refine((q) => q !== 0 && Math.abs(q) <= 1e9, 'كمية غير صالحة'),
        /** Cost per unit (SYP) for stock added (opening balance); defaults to the current average. */
        unitCost: z.coerce.number().min(0).max(1e12).optional(),
        lot: z.string().trim().max(40).optional(),
        expiresOn: isoDateSchema.optional(),
      }),
    )
    .min(1)
    .max(500),
});
export type StockAdjustInput = z.infer<typeof stockAdjustSchema>;

export const stockTransferSchema = z
  .object({
    from: z.uuid(),
    to: z.uuid(),
    date: isoDateSchema.optional(),
    lines: z.array(z.object({ productId: z.uuid(), qty })).min(1).max(500),
  })
  .refine((t) => t.from !== t.to, { message: 'اختر مستودعين مختلفين', path: ['to'] });
export type StockTransferInput = z.infer<typeof stockTransferSchema>;

export const recipeSchema = z.object({
  ingredients: z.array(z.object({ productId: z.uuid(), qty })).max(50),
});
export type RecipeInput = z.infer<typeof recipeSchema>;

export const stockQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  warehouseId: z.uuid().optional(),
  low: queryFlagSchema.optional(),
  barcode: barcode.optional(),
});
export type StockQuery = z.infer<typeof stockQuerySchema>;

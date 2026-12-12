import { type ScaleSettings, STOCK_MOVE_KINDS, STOCK_UNITS } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { bigint, boolean, date, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk } from './_shared';
import { products } from './commerce';
import { businesses } from './directory';
import { erpCurrencyEnum, erpJournalEntries, erpParties } from './erp';
import { users } from './identity';

/**
 * Inventory (docs/MERCHANT_ERP.md §3–4). Quantities are numeric(18,3) (grams of a kilo).
 * Valuation is a moving average per product: purchases blend into it, everything that
 * leaves stock is costed at it. The movement log is append-only.
 */
export const stockUnitEnum = pgEnum('stock_unit', STOCK_UNITS);
export const stockMoveKindEnum = pgEnum('stock_move_kind', STOCK_MOVE_KINDS);

const qty = () => numeric({ precision: 18, scale: 3, mode: 'number' });

/** Per-shop retail settings (docs/RETAIL.md): how the scale's labels read. */
export const retailSettings = pgTable('retail_settings', {
  businessId: uuid()
    .primaryKey()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  scale: jsonb().$type<ScaleSettings>().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Inventory settings of a catalog product (the product itself stays in `products`). */
export const inventoryItems = pgTable(
  'inventory_items',
  {
    productId: uuid()
      .primaryKey()
      .references(() => products.id, { onDelete: 'cascade' }),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    sku: text(),
    unit: stockUnitEnum().notNull().default('piece'),
    soldByWeight: boolean().notNull().default(false),
    /** USD cents; when set, the lira price follows the day rate. */
    priceUsd: bigint({ mode: 'number' }),
    reorderLevel: qty(),
    trackBatches: boolean().notNull().default(false),
    /** Item code the scale prints on its labels (supermarkets). */
    plu: text(),
    /** Active ingredient (pharmacies): search and alternatives. */
    genericName: text(),
    /** Prescription-only: the cashier confirms a prescription. */
    rxOnly: boolean().notNull().default(false),
    avgCost: numeric({ precision: 18, scale: 4, mode: 'number' }).notNull().default(0),
  },
  (t) => [
    index().on(t.businessId),
    uniqueIndex('inventory_items_sku').on(t.businessId, t.sku).where(sql`${t.sku} is not null`),
    uniqueIndex('inventory_items_plu').on(t.businessId, t.plu).where(sql`${t.plu} is not null`),
  ],
);

export const productBarcodes = pgTable(
  'product_barcodes',
  {
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    barcode: text().notNull(),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.businessId, t.barcode] }), index().on(t.productId)],
);

export const warehouses = pgTable(
  'warehouses',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    isDefault: boolean().notNull().default(false),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.businessId), uniqueIndex('warehouses_one_default').on(t.businessId).where(sql`${t.isDefault}`)],
);

export const stockLevels = pgTable(
  'stock_levels',
  {
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    warehouseId: uuid()
      .notNull()
      .references(() => warehouses.id, { onDelete: 'cascade' }),
    businessId: uuid().notNull(),
    qty: qty().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.productId, t.warehouseId] }), index().on(t.businessId)],
);

/** Lots with expiry (pharmacies, food). Sales take the earliest expiry first (FEFO). */
export const stockBatches = pgTable(
  'stock_batches',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    warehouseId: uuid()
      .notNull()
      .references(() => warehouses.id, { onDelete: 'cascade' }),
    lot: text().notNull(),
    expiresOn: date(),
    qty: qty().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.productId, t.warehouseId, t.lot), index().on(t.businessId, t.expiresOn)],
);

export const stockMoves = pgTable(
  'stock_moves',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id),
    warehouseId: uuid()
      .notNull()
      .references(() => warehouses.id),
    date: date().notNull(),
    kind: stockMoveKindEnum().notNull(),
    /** Signed: + into stock, − out of stock. */
    qty: qty().notNull(),
    unitCost: numeric({ precision: 18, scale: 4, mode: 'number' }).notNull(),
    /** Signed SYP value (qty × unitCost, rounded). */
    value: bigint({ mode: 'number' }).notNull(),
    batchId: uuid().references(() => stockBatches.id),
    docType: text(),
    docId: uuid(),
    note: text(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.businessId, t.productId, t.date), index().on(t.businessId, t.docType, t.docId)],
);

/** Bill of materials: selling `productId` consumes `qty` of each ingredient. */
export const recipeLines = pgTable(
  'recipe_lines',
  {
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    ingredientId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    qty: qty().notNull(),
  },
  (t) => [primaryKey({ columns: [t.productId, t.ingredientId] })],
);

export const purchaseInvoices = pgTable(
  'purchase_invoices',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    date: date().notNull(),
    partyId: uuid()
      .notNull()
      .references(() => erpParties.id),
    warehouseId: uuid()
      .notNull()
      .references(() => warehouses.id),
    currency: erpCurrencyEnum().notNull(),
    rate: numeric({ precision: 18, scale: 4, mode: 'number' }).notNull(),
    /** Minor units of `currency`. */
    subtotal: bigint({ mode: 'number' }).notNull(),
    discount: bigint({ mode: 'number' }).notNull().default(0),
    total: bigint({ mode: 'number' }).notNull(),
    baseTotal: bigint({ mode: 'number' }).notNull(),
    paid: bigint({ mode: 'number' }).notNull().default(0),
    supplierRef: text(),
    note: text(),
    entryId: uuid()
      .notNull()
      .references(() => erpJournalEntries.id),
    voidedAt: timestamp({ withTimezone: true }),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.businessId, t.number), index().on(t.businessId, t.partyId)],
);

export const purchaseLines = pgTable(
  'purchase_lines',
  {
    id: pk(),
    invoiceId: uuid()
      .notNull()
      .references(() => purchaseInvoices.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id),
    qty: qty().notNull(),
    unitPrice: bigint({ mode: 'number' }).notNull(),
    lot: text(),
    expiresOn: date(),
  },
  (t) => [index().on(t.invoiceId)],
);

import { type CashBox, POS_SALE_KINDS, POS_SHIFT_STATUSES, type PosPaymentMethod, type PosSaleFlag, type ErpCurrency } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { bigint, boolean, date, index, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk } from './_shared';
import { products } from './commerce';
import { businesses } from './directory';
import { erpJournalEntries, erpParties } from './erp';
import { users } from './identity';
import { warehouses } from './inventory';

/**
 * Point of sale (docs/MERCHANT_ERP.md §5). Shifts and sales are created on the device,
 * often offline, so their ids come from the device and double as idempotency keys:
 * a sale synced twice is stored and posted once.
 */
export const posSaleKindEnum = pgEnum('pos_sale_kind', POS_SALE_KINDS);
export const posShiftStatusEnum = pgEnum('pos_shift_status', POS_SHIFT_STATUSES);

export type PosPaymentRow = { method: PosPaymentMethod; currency: ErpCurrency; amount: number };

export const posRegisters = pgTable(
  'pos_registers',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    warehouseId: uuid()
      .notNull()
      .references(() => warehouses.id),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.businessId)],
);

export const posShifts = pgTable(
  'pos_shifts',
  {
    id: uuid().primaryKey(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    registerId: uuid()
      .notNull()
      .references(() => posRegisters.id),
    status: posShiftStatusEnum().notNull().default('open'),
    openedById: uuid()
      .notNull()
      .references(() => users.id),
    openedAt: timestamp({ withTimezone: true }).notNull(),
    /** Minor units per currency. */
    opening: jsonb().$type<CashBox>().notNull(),
    closedById: uuid().references(() => users.id),
    closedAt: timestamp({ withTimezone: true }),
    expected: jsonb().$type<CashBox>(),
    counted: jsonb().$type<CashBox>(),
    entryId: uuid().references(() => erpJournalEntries.id),
    note: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.businessId, t.openedAt),
    uniqueIndex('pos_shifts_one_open').on(t.registerId).where(sql`${t.status} = 'open'`),
  ],
);

export const posSales = pgTable(
  'pos_sales',
  {
    id: uuid().primaryKey(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    kind: posSaleKindEnum().notNull().default('sale'),
    registerId: uuid()
      .notNull()
      .references(() => posRegisters.id),
    shiftId: uuid()
      .notNull()
      .references(() => posShifts.id),
    returnOfId: uuid(),
    receiptNo: text(),
    soldAt: timestamp({ withTimezone: true }).notNull(),
    date: date().notNull(),
    cashierId: uuid()
      .notNull()
      .references(() => users.id),
    partyId: uuid().references(() => erpParties.id),
    rate: numeric({ precision: 18, scale: 4, mode: 'number' }),
    /** SYP. */
    subtotal: bigint({ mode: 'number' }).notNull(),
    discount: bigint({ mode: 'number' }).notNull().default(0),
    total: bigint({ mode: 'number' }).notNull(),
    /** Display units → stored as minor units of each currency. */
    payments: jsonb().$type<PosPaymentRow[]>().notNull(),
    change: bigint({ mode: 'number' }).notNull().default(0),
    cost: bigint({ mode: 'number' }).notNull().default(0),
    flags: jsonb().$type<PosSaleFlag[]>().notNull().default([]),
    note: text(),
    entryId: uuid()
      .notNull()
      .references(() => erpJournalEntries.id),
    voidedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.businessId, t.number),
    index().on(t.businessId, t.date),
    index().on(t.shiftId),
    index().on(t.returnOfId),
    index('pos_sales_flagged').on(t.businessId).where(sql`jsonb_array_length(${t.flags}) > 0`),
  ],
);

export const posSaleLines = pgTable(
  'pos_sale_lines',
  {
    id: pk(),
    saleId: uuid()
      .notNull()
      .references(() => posSales.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id),
    name: text().notNull(),
    qty: numeric({ precision: 18, scale: 3, mode: 'number' }).notNull(),
    unitPrice: bigint({ mode: 'number' }).notNull(),
    discount: bigint({ mode: 'number' }).notNull().default(0),
    total: bigint({ mode: 'number' }).notNull(),
    unitCost: numeric({ precision: 18, scale: 4, mode: 'number' }).notNull().default(0),
  },
  (t) => [index().on(t.saleId), index().on(t.productId)],
);

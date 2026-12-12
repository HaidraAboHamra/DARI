import { DINING_ITEM_STATUSES, DINING_REQUESTS, DINING_SOURCES, DINING_TAB_STATUSES, type DiningStation, type OrderItemOption } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_shared';
import { products } from './commerce';
import { businesses } from './directory';
import { users } from './identity';
import { venueLayouts } from './seating';

/** Dine-in (docs/RESTAURANT.md): the floor, open checks per table, dishes per course and station. */
export const diningItemStatusEnum = pgEnum('dining_item_status', DINING_ITEM_STATUSES);
export const diningTabStatusEnum = pgEnum('dining_tab_status', DINING_TAB_STATUSES);
export const diningSourceEnum = pgEnum('dining_source', DINING_SOURCES);
export const diningRequestEnum = pgEnum('dining_request', DINING_REQUESTS);

export const diningSettings = pgTable('dining_settings', {
  businessId: uuid()
    .primaryKey()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  layoutId: uuid().references(() => venueLayouts.id, { onDelete: 'set null' }),
  stations: jsonb().$type<DiningStation[]>().notNull(),
  /** Menu section → station id. */
  routes: jsonb().$type<Record<string, string>>().notNull().default({}),
  qrOrdering: boolean().notNull().default(true),
  updatedAt: updatedAt(),
});

/** The random code printed as a QR on each table; reprinting a table issues a new one. */
export const diningTableCodes = pgTable(
  'dining_table_codes',
  {
    code: text().primaryKey(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    tableId: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.businessId, t.tableId)],
);

export const diningTabs = pgTable(
  'dining_tabs',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    tableId: text().notNull(),
    tableLabel: text().notNull(),
    status: diningTabStatusEnum().notNull().default('open'),
    guests: smallint().notNull().default(2),
    waiterId: uuid().references(() => users.id),
    currentCourse: smallint().notNull().default(1),
    request: diningRequestEnum(),
    requestedAt: timestamp({ withTimezone: true }),
    /**
     * The POS sale that settles the check. Reserved before the sale is posted, so a retried
     * settlement posts the same sale once (POS sale ids are idempotency keys) — hence no FK.
     */
    saleId: uuid(),
    openedAt: createdAt(),
    closedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index().on(t.businessId, t.status),
    // One open check per table: two waiters opening the same table get the same check.
    uniqueIndex('dining_tabs_one_open').on(t.businessId, t.tableId).where(sql`${t.status} = 'open'`),
  ],
);

export const diningItems = pgTable(
  'dining_items',
  {
    id: pk(),
    tabId: uuid()
      .notNull()
      .references(() => diningTabs.id, { onDelete: 'cascade' }),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id),
    name: text().notNull(),
    unitPrice: integer().notNull(),
    qty: integer().notNull(),
    options: jsonb().$type<OrderItemOption[]>().notNull().default([]),
    note: text(),
    course: smallint().notNull().default(1),
    station: text().notNull(),
    status: diningItemStatusEnum().notNull(),
    source: diningSourceEnum().notNull().default('staff'),
    addedById: uuid().references(() => users.id),
    createdAt: createdAt(),
    firedAt: timestamp({ withTimezone: true }),
    readyAt: timestamp({ withTimezone: true }),
    servedAt: timestamp({ withTimezone: true }),
    voidReason: text(),
  },
  (t) => [index().on(t.tabId), index('dining_items_kds').on(t.businessId, t.station, t.status)],
);

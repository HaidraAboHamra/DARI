import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk } from './_shared';
import { businesses } from './directory';
import { couponKindEnum, favoriteTypeEnum, merchantServiceEnum, paymentMethodEnum, planEnum } from './enums';
import { users } from './identity';

export const coupons = pgTable(
  'coupons',
  {
    id: pk(),
    /** NULL = Dari's own code: it works at every shop and Dari pays for it. */
    businessId: uuid().references(() => businesses.id, { onDelete: 'cascade' }),
    code: text().notNull(),
    title: text().notNull(),
    kind: couponKindEnum().notNull(),
    value: integer().notNull(),
    minOrder: integer().notNull().default(0),
    maxDiscount: integer(),
    maxUses: integer(),
    /** Uses per customer. */
    perUser: integer(),
    firstOrder: boolean().notNull().default(false),
    usedCount: integer().notNull().default(0),
    startsAt: timestamp({ withTimezone: true }),
    endsAt: timestamp({ withTimezone: true }),
    isPublic: boolean().notNull().default(true),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.businessId, t.code), uniqueIndex('coupons_dari_code_idx').on(t.code).where(sql`${t.businessId} is null`)],
);

/** Audience messaging to consented customers — no contact data leaves the platform (blueprint §8.5). */
export const broadcasts = pgTable(
  'broadcasts',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    title: text().notNull(),
    body: text().notNull(),
    audienceCount: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.businessId, t.id.desc())],
);

export const favorites = pgTable(
  'favorites',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entityType: favoriteTypeEnum().notNull(),
    entityId: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.entityType, t.entityId] }), index().on(t.userId, t.createdAt)],
);

/**
 * Manually recorded payments for a plan or an add-on (exactly one of `plan` / `service`).
 * Revenue-first: manual billing before payment automation.
 */
export const planPayments = pgTable(
  'plan_payments',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id),
    plan: planEnum(),
    service: merchantServiceEnum(),
    months: integer().notNull(),
    amount: integer().notNull(),
    method: paymentMethodEnum().notNull(),
    reference: text(),
    recordedById: uuid()
      .notNull()
      .references(() => users.id),
    /** A bundle from the billing catalogue (its slug). */
    bundleId: text(),
    periodStart: timestamp({ withTimezone: true }).notNull(),
    periodEnd: timestamp({ withTimezone: true }).notNull(),
    /** Client-chosen key: the same key twice records the payment once. */
    idempotencyKey: text().unique(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.businessId, t.id.desc()),
    index().on(t.periodEnd),
    check('plan_payments_one_item', sql`num_nonnulls(${t.plan}, ${t.service}, ${t.bundleId}) = 1`),
  ],
);

export const media = pgTable(
  'media',
  {
    id: pk(),
    ownerId: uuid()
      .notNull()
      .references(() => users.id),
    key: text().notNull().unique(),
    contentType: text().notNull(),
    size: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.ownerId)],
);

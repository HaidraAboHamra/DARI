import { boolean, check, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { createdAt, pk } from './_shared';
import { businesses } from './directory';
import { merchantServiceEnum, planEnum, subscriptionRequestStatusEnum } from './enums';
import { users } from './identity';
import { planPayments } from './marketing';

/** Monthly add-on services a business bought on top of its plan. One row per service, extended on renewal. */
export const businessAddons = pgTable(
  'business_addons',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    service: merchantServiceEnum().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    updatedById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.businessId, t.service)],
);

/** A merchant's request to activate a plan or add-on; staff approve it with a payment, or decline. */
export const subscriptionRequests = pgTable(
  'subscription_requests',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    plan: planEnum(),
    service: merchantServiceEnum(),
    months: integer().notNull(),
    note: text(),
    status: subscriptionRequestStatusEnum().notNull().default('pending'),
    requestedById: uuid()
      .notNull()
      .references(() => users.id),
    decidedById: uuid().references(() => users.id),
    decidedAt: timestamp({ withTimezone: true }),
    decisionNote: text(),
    paymentId: uuid().references(() => planPayments.id),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.status, t.id.desc()),
    index().on(t.businessId, t.id.desc()),
    // One open request per business and item.
    uniqueIndex('subscription_requests_pending_plan').on(t.businessId, t.plan).where(sql`${t.status} = 'pending' and ${t.plan} is not null`),
    uniqueIndex('subscription_requests_pending_service').on(t.businessId, t.service).where(sql`${t.status} = 'pending' and ${t.service} is not null`),
    check('subscription_requests_one_item', sql`(${t.plan} is null) <> (${t.service} is null)`),
  ],
);

/** Dari's per-business override of a service: on or off whatever the plan or add-ons say. */
export const businessServiceSwitches = pgTable(
  'business_service_switches',
  {
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    service: merchantServiceEnum().notNull(),
    enabled: boolean().notNull(),
    note: text(),
    updatedById: uuid()
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.businessId, t.service] })],
);

import { sql } from 'drizzle-orm';
import { boolean, doublePrecision, index, integer, pgTable, real, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_shared';
import { deliveryTasks } from './commerce';
import { courierCashModeEnum, courierStatusEnum, courierVehicleEnum, offerStatusEnum } from './enums';
import { cities } from './geo';
import { users } from './identity';

/** Someone who delivers for Dari: approval, where they are now, and how they handle cash. */
export const couriers = pgTable(
  'couriers',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    cityId: uuid()
      .notNull()
      .references(() => cities.id),
    status: courierStatusEnum().notNull().default('pending'),
    note: text(),
    vehicle: courierVehicleEnum().notNull().default('moto'),
    plate: text(),
    photoUrl: text(),
    online: boolean().notNull().default(false),
    lat: doublePrecision(),
    lng: doublePrecision(),
    lastSeenAt: timestamp({ withTimezone: true }),
    cashMode: courierCashModeEnum().notNull().default('pay_on_pickup'),
    /** The most he may owe Dari before he gets no more cash deliveries. */
    cashLimit: integer().notNull(),
    ratingSum: integer().notNull().default(0),
    ratingCount: integer().notNull().default(0),
    trips: integer().notNull().default(0),
    reviewedById: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.status, t.online)],
);

/** One question to one courier: «do you take this?». The database allows one open question per task and per courier. */
export const deliveryOffers = pgTable(
  'delivery_offers',
  {
    id: pk(),
    taskId: uuid()
      .notNull()
      .references(() => deliveryTasks.id, { onDelete: 'cascade' }),
    courierId: uuid()
      .notNull()
      .references(() => users.id),
    status: offerStatusEnum().notNull().default('offered'),
    /** From the courier to the pickup when asked. */
    km: real(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    answeredAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('delivery_offers_task_open').on(t.taskId).where(sql`${t.status} = 'offered'`),
    uniqueIndex('delivery_offers_courier_open').on(t.courierId).where(sql`${t.status} = 'offered'`),
    index().on(t.taskId, t.courierId),
  ],
);

/** The short conversation between a customer and the courier bringing their order. */
export const deliveryMessages = pgTable(
  'delivery_messages',
  {
    id: pk(),
    taskId: uuid()
      .notNull()
      .references(() => deliveryTasks.id, { onDelete: 'cascade' }),
    senderId: uuid()
      .notNull()
      .references(() => users.id),
    body: text().notNull().default(''),
    photoUrl: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.taskId, t.id)],
);

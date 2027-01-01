import { sql } from 'drizzle-orm';
import { boolean, check, doublePrecision, index, integer, pgEnum, pgTable, primaryKey, real, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { DRIVER_PLAN_IDS, DRIVER_STATUSES, RIDE_CANCELLERS, RIDE_PAYMENTS, RIDE_STATUSES, VEHICLE_TYPES } from '@dari/contracts';
import { createdAt, pk, updatedAt } from './_shared';
import { cities } from './geo';
import { users } from './identity';

export const vehicleTypeEnum = pgEnum('vehicle_type', VEHICLE_TYPES);
export const driverStatusEnum = pgEnum('driver_status', DRIVER_STATUSES);
export const rideStatusEnum = pgEnum('ride_status', RIDE_STATUSES);
export const ridePaymentEnum = pgEnum('ride_payment', RIDE_PAYMENTS);
export const rideCancellerEnum = pgEnum('ride_canceller', RIDE_CANCELLERS);
export const driverPlanEnum = pgEnum('driver_plan', DRIVER_PLAN_IDS);

/** A Dari GO driver: their vehicle, approval, where they are now, their subscription. */
export const drivers = pgTable(
  'drivers',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id),
    status: driverStatusEnum().notNull().default('pending'),
    note: text(),
    vehicleType: vehicleTypeEnum().notNull(),
    make: text().notNull(),
    model: text().notNull(),
    color: text().notNull(),
    plate: text().notNull(),
    photoUrl: text(),
    licenseUrl: text(),
    online: boolean().notNull().default(false),
    lat: doublePrecision(),
    lng: doublePrecision(),
    lastSeenAt: timestamp({ withTimezone: true }),
    ratingSum: integer().notNull().default(0),
    ratingCount: integer().notNull().default(0),
    trips: integer().notNull().default(0),
    plan: driverPlanEnum(),
    planExpiresAt: timestamp({ withTimezone: true }),
    reviewedById: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.status, t.online, t.vehicleType), uniqueIndex('drivers_plate_live').on(sql`upper(${t.plate})`).where(sql`${t.status} in ('pending', 'approved')`)],
);

/** One trip, from the request to the ratings. The fare is fixed when requested. */
export const rides = pgTable(
  'rides',
  {
    id: pk(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id),
    riderId: uuid()
      .notNull()
      .references(() => users.id),
    driverId: uuid().references(() => users.id),
    /** The rider's attempt key: a retried request returns the same ride. */
    key: text().notNull(),
    status: rideStatusEnum().notNull().default('searching'),
    vehicleType: vehicleTypeEnum().notNull(),
    pickupText: text().notNull(),
    pickupLat: doublePrecision().notNull(),
    pickupLng: doublePrecision().notNull(),
    dropoffText: text().notNull(),
    dropoffLat: doublePrecision().notNull(),
    dropoffLng: doublePrecision().notNull(),
    distanceKm: real().notNull(),
    minutes: integer().notNull(),
    fare: integer().notNull(),
    /** Fixed with the fare (the driver's plan at acceptance may lower it). */
    commission: integer().notNull().default(0),
    payment: ridePaymentEnum().notNull(),
    note: text(),
    pin: text().notNull(),
    shareToken: text().notNull(),
    change: integer().notNull().default(0),
    /** When dispatch (re)started: the search radius grows from here. */
    searchStartedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Drivers this search has already been announced to: each one's phone rings once. */
    notifiedIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    /** Booked ahead: the ride waits as `scheduled` until shortly before this time. */
    scheduledAt: timestamp({ withTimezone: true }),
    acceptedAt: timestamp({ withTimezone: true }),
    arrivedAt: timestamp({ withTimezone: true }),
    startedAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelledBy: rideCancellerEnum(),
    cancelReason: text(),
    /** Stars the rider gave the driver, and the driver gave the rider. */
    driverRating: integer(),
    driverComment: text(),
    riderRating: integer(),
    sosAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.riderId, t.key),
    uniqueIndex().on(t.shareToken),
    // One live ride per rider and per driver, enforced by the database.
    uniqueIndex('rides_rider_active').on(t.riderId).where(sql`${t.status} in ('searching', 'accepted', 'arrived', 'in_progress')`),
    uniqueIndex('rides_driver_active').on(t.driverId).where(sql`${t.status} in ('accepted', 'arrived', 'in_progress')`),
    index().on(t.status, t.vehicleType, t.searchStartedAt),
    index().on(t.riderId, t.id),
    index().on(t.driverId, t.id),
    check('rides_fare_positive', sql`${t.fare} > 0`),
  ],
);

/** Rides a driver passed on: never offered to them again. */
export const rideDeclines = pgTable(
  'ride_declines',
  {
    rideId: uuid()
      .notNull()
      .references(() => rides.id, { onDelete: 'cascade' }),
    driverId: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.rideId, t.driverId] })],
);

/** The short conversation between a rider and the driver on the way. */
export const rideMessages = pgTable(
  'ride_messages',
  {
    id: pk(),
    rideId: uuid()
      .notNull()
      .references(() => rides.id, { onDelete: 'cascade' }),
    senderId: uuid()
      .notNull()
      .references(() => users.id),
    body: text().notNull().default(''),
    photoUrl: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.rideId, t.id)],
);

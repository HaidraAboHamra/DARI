import type { SeatingLayout } from '@dari/contracts';
import { index, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_shared';
import { businesses } from './directory';
import { layoutKindEnum, seatStateEnum } from './enums';
import { cityEvents, tickets } from './events';
import { users } from './identity';

/** A business' library of drawn plans: its hall, its buses, its dining room. */
export const venueLayouts = pgTable(
  'venue_layouts',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    kind: layoutKindEnum().notNull(),
    layout: jsonb().$type<SeatingLayout>().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.businessId)],
);

/**
 * Taken seats of an event. A free seat has no row; the primary key is what makes double-booking
 * impossible: two buyers racing for one seat cannot both insert it.
 */
export const eventSeats = pgTable(
  'event_seats',
  {
    eventId: uuid()
      .notNull()
      .references(() => cityEvents.id, { onDelete: 'cascade' }),
    seatKey: text().notNull(),
    state: seatStateEnum().notNull(),
    ticketId: uuid().references(() => tickets.id, { onDelete: 'cascade' }),
    guestName: text(),
    guestPhone: text(),
    note: text(),
    updatedById: uuid().references(() => users.id),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.seatKey] }), index().on(t.ticketId)],
);

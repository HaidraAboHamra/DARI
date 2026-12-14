import { index, integer, pgEnum, pgTable, text, timestamp, uuid, boolean } from 'drizzle-orm/pg-core';
import { STAFF_NOTE_ENTITIES, SUPPORT_CATEGORIES, SUPPORT_PRIORITIES, SUPPORT_STATUSES } from '@dari/contracts';
import { createdAt, pk, updatedAt } from './_shared';
import { orders } from './commerce';
import { users } from './identity';
import { rides } from './rides';

export const supportCategoryEnum = pgEnum('support_category', SUPPORT_CATEGORIES);
export const supportPriorityEnum = pgEnum('support_priority', SUPPORT_PRIORITIES);
export const supportStatusEnum = pgEnum('support_status', SUPPORT_STATUSES);
export const staffNoteEntityEnum = pgEnum('staff_note_entity', STAFF_NOTE_ENTITIES);

/** A customer's, driver's or merchant's request for help, worked by support staff against an SLA. */
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: pk(),
    /** Short number people can quote on the phone. */
    number: integer().generatedAlwaysAsIdentity({ startWith: 1001 }).notNull().unique(),
    category: supportCategoryEnum().notNull(),
    priority: supportPriorityEnum().notNull(),
    status: supportStatusEnum().notNull().default('open'),
    subject: text().notNull(),
    openedById: uuid()
      .notNull()
      .references(() => users.id),
    assigneeId: uuid().references(() => users.id),
    orderId: uuid().references(() => orders.id),
    rideId: uuid().references(() => rides.id),
    dueAt: timestamp({ withTimezone: true }).notNull(),
    firstResponseAt: timestamp({ withTimezone: true }),
    resolvedAt: timestamp({ withTimezone: true }),
    lastMessageAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.status, t.dueAt), index().on(t.openedById, t.id.desc()), index().on(t.assigneeId, t.status), index().on(t.orderId)],
);

export const supportMessages = pgTable(
  'support_messages',
  {
    id: pk(),
    ticketId: uuid()
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    body: text().notNull(),
    /** A note between staff; never shown to the person who opened the ticket. */
    internal: boolean().notNull().default(false),
    fromStaff: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.ticketId, t.id)],
);

/** Private notes staff leave on an order, a person, a business or a ride. */
export const staffNotes = pgTable(
  'staff_notes',
  {
    id: pk(),
    entityType: staffNoteEntityEnum().notNull(),
    entityId: uuid().notNull(),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.entityType, t.entityId, t.id.desc())],
);

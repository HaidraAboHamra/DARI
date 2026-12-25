import type { OpeningHours, PlaceProposal, SuggestionKind, SuggestionStatus } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { boolean, date, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_shared';
import { businesses } from './directory';
import { contentStatusEnum } from './enums';
import { cities } from './geo';
import { users } from './identity';

/** Map layers are data: adding a row adds a layer to every app, with no code change. */
export const mapLayers = pgTable('map_layers', {
  id: pk(),
  slug: text().notNull().unique(),
  nameAr: text().notNull(),
  icon: text().notNull(),
  color: text().notNull(),
  sortOrder: integer().notNull().default(0),
  isActive: boolean().notNull().default(true),
  /** Businesses of this category also appear on the layer (pharmacies registered in Dari). */
  businessCategorySlug: text(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const places = pgTable(
  'places',
  {
    id: pk(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id),
    layerId: uuid()
      .notNull()
      .references(() => mapLayers.id),
    slug: text().notNull().unique(),
    name: text().notNull(),
    addressHint: text(),
    lat: doublePrecision().notNull(),
    lng: doublePrecision().notNull(),
    phone: text(),
    whatsapp: text(),
    /** Null = unknown, which is not the same as closed. */
    openingHours: jsonb().$type<OpeningHours>(),
    lastVerifiedAt: timestamp({ withTimezone: true }),
    status: contentStatusEnum().notNull().default('draft'),
    isSample: boolean().notNull().default(false),
    /** The same place as a registered business: the map then shows one pin, not two. */
    businessId: uuid().references(() => businesses.id, { onDelete: 'set null' }),
    /** Soft delete: offline copies must learn that a place is gone. */
    deletedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.cityId, t.updatedAt), index().on(t.layerId), index().on(t.businessId)],
);

/** What visitors propose. Nothing here is public: approving one writes to `places`. */
export const placeSuggestions = pgTable(
  'place_suggestions',
  {
    id: pk(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Set by the sender's device, so a resend after a dropped connection stores nothing twice. */
    clientKey: uuid().notNull(),
    kind: text().$type<SuggestionKind>().notNull(),
    /** The corrected place; for a new one, the place it became. */
    placeId: uuid().references(() => places.id, { onDelete: 'set null' }),
    proposal: jsonb().$type<PlaceProposal>().notNull(),
    gone: boolean().notNull().default(false),
    note: text(),
    photos: jsonb().$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    status: text().$type<SuggestionStatus>().notNull().default('pending'),
    reviewNote: text(),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique().on(t.userId, t.clientKey), index().on(t.cityId, t.status, t.id), index().on(t.placeId)],
);

/** Duty table («مناوبات»): which pharmacy is on duty on a local day. Null times = only the day is known. */
export const pharmacyDuty = pgTable(
  'pharmacy_duty',
  {
    id: pk(),
    placeId: uuid()
      .notNull()
      .references(() => places.id, { onDelete: 'cascade' }),
    date: date().notNull(),
    startsAt: text(),
    endsAt: text(),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.placeId, t.date), index().on(t.date)],
);

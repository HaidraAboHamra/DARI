import type { OpeningHours } from '@dari/contracts';
import { boolean, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_shared';
import { businesses } from './directory';
import { contentStatusEnum } from './enums';
import { cities } from './geo';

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

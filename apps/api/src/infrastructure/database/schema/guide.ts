import type { GuideField, GuideImage, GuideSource } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_shared';
import { contentStatusEnum } from './enums';
import { cities } from './geo';
import { places } from './places';

/** Tourist guide: one page per landmark. An unknown fact stays null. */
export const guideArticles = pgTable(
  'guide_articles',
  {
    id: pk(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id),
    /** Its pin on the map; the coordinates live there only. */
    placeId: uuid().references(() => places.id, { onDelete: 'set null' }),
    slug: text().notNull().unique(),
    name: text().notNull(),
    summary: text(),
    description: text(),
    history: text(),
    images: jsonb().$type<GuideImage[]>().notNull().default(sql`'[]'::jsonb`),
    directions: text(),
    bestTime: text(),
    duration: text(),
    siteCondition: text(),
    safety: text(),
    sources: jsonb().$type<GuideSource[]>().notNull().default(sql`'[]'::jsonb`),
    /** Filled fields nobody has confirmed yet. */
    unconfirmed: jsonb().$type<GuideField[]>().notNull().default(sql`'[]'::jsonb`),
    /** For reviewers; never sent to visitors. */
    editorNote: text(),
    lastReviewedAt: timestamp({ withTimezone: true }),
    status: contentStatusEnum().notNull().default('draft'),
    isSample: boolean().notNull().default(false),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.cityId, t.status), index().on(t.placeId)],
);

/** Routes («يوم في سلمية»): an ordered list of places. */
export const guideRoutes = pgTable(
  'guide_routes',
  {
    id: pk(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id),
    slug: text().notNull().unique(),
    title: text().notNull(),
    summary: text(),
    description: text(),
    duration: text(),
    status: contentStatusEnum().notNull().default('draft'),
    isSample: boolean().notNull().default(false),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.cityId, t.status)],
);

export const guideRouteStops = pgTable(
  'guide_route_stops',
  {
    id: pk(),
    routeId: uuid()
      .notNull()
      .references(() => guideRoutes.id, { onDelete: 'cascade' }),
    placeId: uuid()
      .notNull()
      .references(() => places.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    note: text(),
    /** Paid placement: shown as «إعلان». */
    isAd: boolean().notNull().default(false),
  },
  (t) => [unique().on(t.routeId, t.position), index().on(t.placeId)],
);

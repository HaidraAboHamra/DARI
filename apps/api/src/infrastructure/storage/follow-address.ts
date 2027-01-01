import { sql } from 'drizzle-orm';
import { toSnakeCase } from 'drizzle-orm/casing';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { Database } from '../database/database.module';
import * as s from '../database/schema';
import type { ObjectStorage } from './object-storage';

/** Every column that holds the address of an uploaded picture. */
const COLUMNS: PgColumn[] = [
  s.products.imageUrl,
  s.businesses.logoUrl,
  s.businesses.coverUrl,
  s.articles.coverUrl,
  s.cityEvents.coverUrl,
  s.promoBanners.imageUrl,
  s.deliveryTasks.receiptUrl,
  s.deliveryTasks.proofUrl,
  s.deliveryMessages.photoUrl,
  s.rideMessages.photoUrl,
  s.couriers.photoUrl,
  s.drivers.photoUrl,
  s.drivers.licenseUrl,
  s.guideArticles.images,
  s.placeSuggestions.photos,
  s.propertyListings.images,
];
/** An address made by any storage of ours, and the key at its end (see MediaService). */
const ADDRESS = String.raw`https?://[^\s"'{},]+/(\d{4}/\d{2}/[0-9a-f-]{36}\.(?:jpg|png|webp))`;

/**
 * Pictures are stored with their full address, so a new domain or a new server would leave them
 * pointing at the old one. Run after the migrations; changes nothing when the address is the same.
 */
export async function followAddress(db: Database, storage: ObjectStorage): Promise<number> {
  const to = storage.publicUrl(String.raw`\1`);
  let moved = 0;
  for (const column of COLUMNS) {
    const name = sql.identifier(toSnakeCase(column.name));
    const next = sql`regexp_replace(${name}::text, ${ADDRESS}, ${to}, 'g')`;
    const { rowCount } = await db.execute(sql`update ${column.table} set ${name} = ${next}::${sql.raw(column.getSQLType())} where ${name}::text ~ ${ADDRESS} and ${next} <> ${name}::text`);
    moved += rowCount ?? 0;
  }
  return moved;
}
